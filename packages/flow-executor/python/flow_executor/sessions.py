"""Multi-turn session helpers and SQLite SessionStore (horizontal capability).

Runtimes hydrate/persist FlowState ``variables`` across turns that share a
``sessionId``. The executor itself stays store-agnostic — see design.md for
``multi-turn-sessions`` and ``commercial-sessions``.
"""

from __future__ import annotations

import json
import sqlite3
import time
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

from .state import JSONValue

DEFAULT_LIST_WAITING_LIMIT = 100

END_SESSION_KEY = "_endSession"
AWAIT_EXTERNAL_KEY = "_awaitExternal"
AWAIT_REASON_KEY = "_awaitReason"
AWAIT_TOKEN_KEY = "_awaitToken"
AWAIT_NODE_ID_KEY = "_awaitNodeId"
DEFAULT_TTL_SECONDS = 86_400
DEFAULT_MAX_VARIABLES_BYTES = 65_536
DEFAULT_SESSION_DB_FILENAME = ".conversation_sessions.sqlite3"


class SessionVariablesTooLargeError(ValueError):
    """Raised when persisted session variables exceed maxVariablesBytes."""


@dataclass(frozen=True)
class WaitingSession:
    """Metadata for a session paused on await_external (no full variables)."""

    session_id: str
    reason: str
    token: str
    updated_at: float
    node_id: str | None = None

    def to_wire(self) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "sessionId": self.session_id,
            "reason": self.reason,
            "token": self.token,
            "updatedAt": self.updated_at,
        }
        if self.node_id:
            payload["nodeId"] = self.node_id
        return payload


def waiting_session_from_variables(
    session_id: str,
    variables: Mapping[str, Any],
    *,
    updated_at: float,
) -> WaitingSession | None:
    """Build WaitingSession when `_awaitExternal` is boolean true; else None."""
    if variables.get(AWAIT_EXTERNAL_KEY) is not True:
        return None
    token = variables.get(AWAIT_TOKEN_KEY)
    reason = variables.get(AWAIT_REASON_KEY)
    if not isinstance(token, str) or not token:
        token = "unknown"
    if not isinstance(reason, str) or not reason:
        reason = "await_external"
    node_id = variables.get(AWAIT_NODE_ID_KEY)
    return WaitingSession(
        session_id=session_id,
        reason=reason,
        token=token,
        updated_at=float(updated_at),
        node_id=node_id if isinstance(node_id, str) and node_id else None,
    )


def merge_session_variables(
    stored: Mapping[str, JSONValue] | None,
    request: Mapping[str, Any] | None,
) -> dict[str, JSONValue]:
    """Merge stored session variables with request variables (request wins)."""
    merged: dict[str, JSONValue] = dict(stored or {})
    for key, value in dict(request or {}).items():
        merged[str(key)] = value  # type: ignore[assignment]
    return merged


def should_end_session(variables: Mapping[str, JSONValue] | None) -> bool:
    """True when the flow set the reserved ``_endSession`` flag to boolean true."""
    if not variables:
        return False
    return variables.get(END_SESSION_KEY) is True


def should_await_external(variables: Mapping[str, JSONValue] | None) -> bool:
    """True when the flow set ``_awaitExternal`` to boolean true (handoff / resume)."""
    if not variables:
        return False
    return variables.get(AWAIT_EXTERNAL_KEY) is True


def await_external_payload(
    variables: Mapping[str, JSONValue] | None,
) -> dict[str, str] | None:
    """Wire ``awaitExternal`` object when waiting; None otherwise."""
    if not should_await_external(variables):
        return None
    assert variables is not None
    token = variables.get(AWAIT_TOKEN_KEY)
    reason = variables.get(AWAIT_REASON_KEY)
    if not isinstance(token, str) or not token or not isinstance(reason, str) or not reason:
        return {"token": "unknown", "reason": "await_external"}
    payload: dict[str, str] = {"token": token, "reason": reason}
    node_id = variables.get(AWAIT_NODE_ID_KEY)
    if isinstance(node_id, str) and node_id:
        payload["nodeId"] = node_id
    return payload


def resolve_wire_status(executor_status: str, variables: Mapping[str, JSONValue] | None) -> str:
    """Map executor status + await flags to RunResult.status."""
    if executor_status == "error":
        return "error"
    if should_await_external(variables):
        return "waiting"
    return "success"


def resolve_ttl_seconds(ttl_seconds: int | None) -> int:
    if ttl_seconds is None:
        return DEFAULT_TTL_SECONDS
    return max(60, min(int(ttl_seconds), 2_592_000))


def resolve_idle_timeout_seconds(idle_timeout_seconds: int | None) -> int | None:
    if idle_timeout_seconds is None:
        return None
    return max(60, min(int(idle_timeout_seconds), 2_592_000))


def resolve_max_variables_bytes(max_variables_bytes: int | None) -> int:
    if max_variables_bytes is None:
        return DEFAULT_MAX_VARIABLES_BYTES
    return max(1024, min(int(max_variables_bytes), 1_048_576))


def encode_session_variables(
    variables: Mapping[str, JSONValue],
    *,
    max_variables_bytes: int | None = None,
) -> str:
    payload = json.dumps(dict(variables), ensure_ascii=False, default=str)
    limit = resolve_max_variables_bytes(max_variables_bytes)
    size = len(payload.encode("utf-8"))
    if size > limit:
        raise SessionVariablesTooLargeError(
            f"session variables payload is {size} bytes; maxVariablesBytes is {limit}"
        )
    return payload


class SessionStore(Protocol):
    def load(
        self,
        scope_key: str,
        session_id: str,
        *,
        idle_timeout_seconds: int | None = None,
    ) -> dict[str, JSONValue] | None: ...

    def save(
        self,
        scope_key: str,
        session_id: str,
        variables: Mapping[str, JSONValue],
        *,
        ttl_seconds: int,
        max_variables_bytes: int | None = None,
    ) -> None: ...

    def delete(self, scope_key: str, session_id: str) -> None: ...

    def list_waiting(
        self,
        scope_key: str,
        *,
        idle_timeout_seconds: int | None = None,
        limit: int = DEFAULT_LIST_WAITING_LIMIT,
    ) -> list[WaitingSession]: ...


class SqliteSessionStore:
    """Durable SQLite session store for standalone (and tests)."""

    def __init__(self, db_path: Path) -> None:
        self._db_path = db_path
        self._db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(self._db_path, timeout=5)

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS conversation_sessions (
                  scope_key TEXT NOT NULL,
                  session_id TEXT NOT NULL,
                  variables TEXT NOT NULL,
                  expires_at REAL NOT NULL,
                  updated_at REAL NOT NULL,
                  PRIMARY KEY (scope_key, session_id)
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS conversation_sessions_expires_at_idx "
                "ON conversation_sessions (expires_at)"
            )
            conn.commit()

    def load(
        self,
        scope_key: str,
        session_id: str,
        *,
        idle_timeout_seconds: int | None = None,
    ) -> dict[str, JSONValue] | None:
        now = time.time()
        idle = resolve_idle_timeout_seconds(idle_timeout_seconds)
        with self._connect() as conn:
            row = conn.execute(
                "SELECT variables, expires_at, updated_at FROM conversation_sessions "
                "WHERE scope_key = ? AND session_id = ?",
                (scope_key, session_id),
            ).fetchone()
            if row is None:
                return None
            variables_json, expires_at, updated_at = row
            expired = float(expires_at) <= now
            idle_expired = idle is not None and (now - float(updated_at)) > idle
            if expired or idle_expired:
                conn.execute(
                    "DELETE FROM conversation_sessions WHERE scope_key = ? AND session_id = ?",
                    (scope_key, session_id),
                )
                conn.commit()
                return None
            data = json.loads(variables_json)
            if not isinstance(data, dict):
                return {}
            return data

    def save(
        self,
        scope_key: str,
        session_id: str,
        variables: Mapping[str, JSONValue],
        *,
        ttl_seconds: int,
        max_variables_bytes: int | None = None,
    ) -> None:
        now = time.time()
        ttl = resolve_ttl_seconds(ttl_seconds)
        expires_at = now + ttl
        payload = encode_session_variables(
            variables, max_variables_bytes=max_variables_bytes
        )
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO conversation_sessions
                  (scope_key, session_id, variables, expires_at, updated_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(scope_key, session_id) DO UPDATE SET
                  variables = excluded.variables,
                  expires_at = excluded.expires_at,
                  updated_at = excluded.updated_at
                """,
                (scope_key, session_id, payload, expires_at, now),
            )
            conn.commit()

    def delete(self, scope_key: str, session_id: str) -> None:
        with self._connect() as conn:
            conn.execute(
                "DELETE FROM conversation_sessions WHERE scope_key = ? AND session_id = ?",
                (scope_key, session_id),
            )
            conn.commit()

    def list_waiting(
        self,
        scope_key: str,
        *,
        idle_timeout_seconds: int | None = None,
        limit: int = DEFAULT_LIST_WAITING_LIMIT,
    ) -> list[WaitingSession]:
        now = time.time()
        idle = resolve_idle_timeout_seconds(idle_timeout_seconds)
        cap = max(1, min(int(limit), DEFAULT_LIST_WAITING_LIMIT))
        waiting: list[WaitingSession] = []
        stale_ids: list[str] = []
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT session_id, variables, expires_at, updated_at "
                "FROM conversation_sessions WHERE scope_key = ? "
                "ORDER BY updated_at DESC",
                (scope_key,),
            ).fetchall()
            for session_id, variables_json, expires_at, updated_at in rows:
                expired = float(expires_at) <= now
                idle_expired = idle is not None and (now - float(updated_at)) > idle
                if expired or idle_expired:
                    stale_ids.append(str(session_id))
                    continue
                try:
                    data = json.loads(variables_json)
                except json.JSONDecodeError:
                    continue
                if not isinstance(data, dict):
                    continue
                item = waiting_session_from_variables(
                    str(session_id), data, updated_at=float(updated_at)
                )
                if item is not None:
                    waiting.append(item)
                    if len(waiting) >= cap:
                        break
            for stale_id in stale_ids:
                conn.execute(
                    "DELETE FROM conversation_sessions WHERE scope_key = ? AND session_id = ?",
                    (scope_key, stale_id),
                )
            if stale_ids:
                conn.commit()
        return waiting
