"""Conversation session store for hosted /run (Postgres or SQLite fallback)."""

from __future__ import annotations

import json
import os
import tempfile
from collections.abc import Mapping
from pathlib import Path

from flow_executor.sessions import SqliteSessionStore, resolve_ttl_seconds
from flow_executor.state import JSONValue

try:
    import psycopg
except ImportError:  # pragma: no cover
    psycopg = None  # type: ignore[assignment]


class PostgresSessionStore:
    def __init__(self, database_url: str) -> None:
        if psycopg is None:
            raise RuntimeError("psycopg is required for PostgresSessionStore")
        self._dsn = _to_psycopg_dsn(database_url)
        self._ensure_table()

    def _connect(self):
        return psycopg.connect(self._dsn)

    def _ensure_table(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS conversation_sessions (
                  scope_key TEXT NOT NULL,
                  session_id TEXT NOT NULL,
                  variables JSONB NOT NULL DEFAULT '{}'::jsonb,
                  expires_at TIMESTAMPTZ NOT NULL,
                  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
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
        from flow_executor.sessions import resolve_idle_timeout_seconds

        idle = resolve_idle_timeout_seconds(idle_timeout_seconds)
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT variables, updated_at
                FROM conversation_sessions
                WHERE scope_key = %s AND session_id = %s AND expires_at > now()
                """,
                (scope_key, session_id),
            ).fetchone()
            if row is None:
                conn.execute(
                    """
                    DELETE FROM conversation_sessions
                    WHERE scope_key = %s AND session_id = %s AND expires_at <= now()
                    """,
                    (scope_key, session_id),
                )
                conn.commit()
                return None
            variables, updated_at = row
            if idle is not None:
                # updated_at is timestamptz; compare via epoch.
                age_row = conn.execute(
                    "SELECT EXTRACT(EPOCH FROM (now() - %s::timestamptz))",
                    (updated_at,),
                ).fetchone()
                age = float(age_row[0]) if age_row and age_row[0] is not None else 0.0
                if age > idle:
                    conn.execute(
                        """
                        DELETE FROM conversation_sessions
                        WHERE scope_key = %s AND session_id = %s
                        """,
                        (scope_key, session_id),
                    )
                    conn.commit()
                    return None
            if isinstance(variables, str):
                data = json.loads(variables)
            else:
                data = dict(variables)
            return data if isinstance(data, dict) else {}

    def save(
        self,
        scope_key: str,
        session_id: str,
        variables: Mapping[str, JSONValue],
        *,
        ttl_seconds: int,
        max_variables_bytes: int | None = None,
    ) -> None:
        from flow_executor.sessions import encode_session_variables

        ttl = resolve_ttl_seconds(ttl_seconds)
        payload = encode_session_variables(
            variables, max_variables_bytes=max_variables_bytes
        )
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO conversation_sessions
                  (scope_key, session_id, variables, expires_at, updated_at)
                VALUES (
                  %s, %s, %s::jsonb,
                  now() + (%s || ' seconds')::interval,
                  now()
                )
                ON CONFLICT (scope_key, session_id) DO UPDATE SET
                  variables = EXCLUDED.variables,
                  expires_at = EXCLUDED.expires_at,
                  updated_at = EXCLUDED.updated_at
                """,
                (scope_key, session_id, payload, str(ttl)),
            )
            conn.commit()

    def delete(self, scope_key: str, session_id: str) -> None:
        with self._connect() as conn:
            conn.execute(
                "DELETE FROM conversation_sessions WHERE scope_key = %s AND session_id = %s",
                (scope_key, session_id),
            )
            conn.commit()

    def list_waiting(
        self,
        scope_key: str,
        *,
        idle_timeout_seconds: int | None = None,
        limit: int = 100,
    ) -> list:
        from flow_executor.sessions import (
            DEFAULT_LIST_WAITING_LIMIT,
            WaitingSession,
            resolve_idle_timeout_seconds,
            waiting_session_from_variables,
        )

        idle = resolve_idle_timeout_seconds(idle_timeout_seconds)
        cap = max(1, min(int(limit), DEFAULT_LIST_WAITING_LIMIT))
        waiting: list[WaitingSession] = []
        stale_ids: list[str] = []
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT session_id, variables, updated_at,
                       EXTRACT(EPOCH FROM updated_at) AS updated_epoch,
                       (expires_at <= now()) AS is_expired
                FROM conversation_sessions
                WHERE scope_key = %s
                ORDER BY updated_at DESC
                """,
                (scope_key,),
            ).fetchall()
            for session_id, variables, updated_at, updated_epoch, is_expired in rows:
                if is_expired:
                    stale_ids.append(str(session_id))
                    continue
                if idle is not None:
                    age_row = conn.execute(
                        "SELECT EXTRACT(EPOCH FROM (now() - %s::timestamptz))",
                        (updated_at,),
                    ).fetchone()
                    age = float(age_row[0]) if age_row and age_row[0] is not None else 0.0
                    if age > idle:
                        stale_ids.append(str(session_id))
                        continue
                if isinstance(variables, str):
                    data = json.loads(variables)
                else:
                    data = dict(variables)
                if not isinstance(data, dict):
                    continue
                item = waiting_session_from_variables(
                    str(session_id),
                    data,
                    updated_at=float(updated_epoch or 0.0),
                )
                if item is not None:
                    waiting.append(item)
                    if len(waiting) >= cap:
                        break
            for stale_id in stale_ids:
                conn.execute(
                    "DELETE FROM conversation_sessions WHERE scope_key = %s AND session_id = %s",
                    (scope_key, stale_id),
                )
            if stale_ids:
                conn.commit()
        return waiting


def _to_psycopg_dsn(url: str) -> str:
    if url.startswith("postgres://"):
        return "postgresql://" + url[len("postgres://") :]
    return url


_store: PostgresSessionStore | SqliteSessionStore | None = None
_init_attempted = False


def get_session_store() -> PostgresSessionStore | SqliteSessionStore | None:
    """Postgres when DATABASE_URL is set; otherwise SQLite under SESSION_STATE_DIR/tmp."""
    global _store, _init_attempted
    if _store is not None:
        return _store
    if _init_attempted:
        return None
    _init_attempted = True
    url = os.environ.get("DATABASE_URL", "").strip()
    if url:
        _store = PostgresSessionStore(url)
        return _store
    state_dir = Path(os.environ.get("SESSION_STATE_DIR") or tempfile.gettempdir())
    _store = SqliteSessionStore(state_dir / ".runtime_conversation_sessions.sqlite3")
    return _store


def reset_session_store_for_tests() -> None:
    global _store, _init_attempted
    _store = None
    _init_attempted = False


def scope_key_for_run(*, flow_id: str, version: str) -> str:
    return f"{flow_id}:{version}"
