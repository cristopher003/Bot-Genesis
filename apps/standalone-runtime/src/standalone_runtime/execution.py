"""Shared standalone execution-to-wire-contract mapping + multi-turn sessions."""

from __future__ import annotations

import os
import uuid
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from flow_executor import execute
from flow_executor.sessions import (
    DEFAULT_SESSION_DB_FILENAME,
    DEFAULT_TTL_SECONDS,
    SqliteSessionStore,
    await_external_payload,
    merge_session_variables,
    resolve_idle_timeout_seconds,
    resolve_max_variables_bytes,
    resolve_ttl_seconds,
    resolve_wire_status,
    should_end_session,
)
from shared_types import RunResult
from shared_types.generated.models import AwaitExternal, Output

from .loader import LoadedBundle

_store_cache: dict[str, SqliteSessionStore] = {}


def _session_enabled(bundle: LoadedBundle) -> bool:
    session = getattr(bundle.manifest, "session", None)
    if session is None:
        return False
    enabled = getattr(session, "enabled", None)
    if enabled is None and isinstance(session, dict):
        enabled = session.get("enabled")
    return bool(enabled)


def _session_field(bundle: LoadedBundle, name: str) -> Any:
    session = getattr(bundle.manifest, "session", None)
    if session is None:
        return None
    value = getattr(session, name, None)
    if value is None and isinstance(session, dict):
        value = session.get(name)
    return value


def _session_ttl(bundle: LoadedBundle) -> int:
    ttl = _session_field(bundle, "ttlSeconds")
    return resolve_ttl_seconds(int(ttl) if ttl is not None else DEFAULT_TTL_SECONDS)


def _session_idle(bundle: LoadedBundle) -> int | None:
    idle = _session_field(bundle, "idleTimeoutSeconds")
    return resolve_idle_timeout_seconds(int(idle) if idle is not None else None)


def _session_max_bytes(bundle: LoadedBundle) -> int:
    raw = _session_field(bundle, "maxVariablesBytes")
    return resolve_max_variables_bytes(int(raw) if raw is not None else None)


def _state_dir(bundle: LoadedBundle) -> Path:
    env = os.environ.get("SESSION_STATE_DIR") or os.environ.get("WHATSAPP_STATE_DIR")
    if env:
        return Path(env)
    return bundle.directory


def _get_store(bundle: LoadedBundle) -> SqliteSessionStore:
    path = _state_dir(bundle) / DEFAULT_SESSION_DB_FILENAME
    key = str(path.resolve())
    store = _store_cache.get(key)
    if store is None:
        store = SqliteSessionStore(path)
        _store_cache[key] = store
    return store


def list_waiting_for_bundle(bundle: LoadedBundle) -> list[dict[str, Any]]:
    """Wire-ready waiting sessions for the loaded bot (scope = manifest.botId)."""
    if not _session_enabled(bundle):
        return []
    store = _get_store(bundle)
    items = store.list_waiting(
        bundle.manifest.botId,
        idle_timeout_seconds=_session_idle(bundle),
    )
    return [item.to_wire() for item in items]


def _output_from_result(result: Any) -> Output | None:
    if not result.output:
        return None
    text = (result.output or {}).get("text")
    messages = (result.output or {}).get("messages")
    kwargs: dict[str, Any] = {}
    if text is not None:
        kwargs["text"] = text
    if isinstance(messages, list) and messages:
        kwargs["messages"] = messages
    return Output(**kwargs) if kwargs else None


def _run_result_from_execution(
    *,
    wire_schema: Any,
    session_id: str,
    result: Any,
) -> RunResult:
    wire_status = resolve_wire_status(result.status, result.variables)
    await_payload = await_external_payload(result.variables)
    return RunResult(
        schemaVersion=wire_schema,
        sessionId=session_id,
        status=wire_status,
        output=_output_from_result(result),
        error=result.error,
        traceId=result.trace_id,
        variables=result.variables or None,
        awaitExternal=AwaitExternal(**await_payload) if await_payload else None,
    )


def run_bundle(
    bundle: LoadedBundle,
    *,
    input_text: str,
    variables: Mapping[str, Any] | None = None,
    session_id: str | None = None,
    input_attachments: list[dict[str, Any]] | None = None,
) -> RunResult:
    """Execute the loaded FlowIR and return the canonical RunResult."""
    resolved_session_id = session_id or str(uuid.uuid4())
    scope_key = bundle.manifest.botId
    merged: dict[str, Any] = dict(variables or {})
    store: SqliteSessionStore | None = None

    # Wire contract RunResult.schemaVersion is always the /run schema (2026-01),
    # independent of FlowIR canvas revision (2026-01 | 2026-02).
    wire_schema: Any = "2026-01"

    if _session_enabled(bundle):
        store = _get_store(bundle)
        try:
            stored = store.load(
                scope_key,
                resolved_session_id,
                idle_timeout_seconds=_session_idle(bundle),
            )
        except Exception as exc:  # noqa: BLE001
            return RunResult(
                schemaVersion=wire_schema,
                sessionId=resolved_session_id,
                status="error",
                error=f"Session store load failed: {exc}",
            )
        merged = merge_session_variables(stored, merged)

    result = execute(
        bundle.flow_ir,
        input_text=input_text,
        variables=merged,
        session_id=resolved_session_id,
        input_attachments=input_attachments,
    )

    if store is not None and result.status == "success":
        try:
            if should_end_session(result.variables):
                store.delete(scope_key, resolved_session_id)
            else:
                store.save(
                    scope_key,
                    resolved_session_id,
                    result.variables,
                    ttl_seconds=_session_ttl(bundle),
                    max_variables_bytes=_session_max_bytes(bundle),
                )
        except Exception as exc:  # noqa: BLE001
            return RunResult(
                schemaVersion=wire_schema,
                sessionId=resolved_session_id,
                status="error",
                error=f"Session store persist failed: {exc}",
                output=_output_from_result(result),
                traceId=result.trace_id,
                variables=result.variables or None,
            )

    return _run_result_from_execution(
        wire_schema=wire_schema,
        session_id=resolved_session_id,
        result=result,
    )
