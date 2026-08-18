"""POST /run — real execution with optional multi-turn session persistence."""

from __future__ import annotations

import uuid
from collections.abc import Mapping
from typing import Any, Protocol

from fastapi import APIRouter, Depends, HTTPException, Request
from flow_executor import AdapterRegistry, execute
from flow_executor.adapters import secret_overlay_scope
from flow_executor.sessions import (
    DEFAULT_TTL_SECONDS,
    await_external_payload,
    merge_session_variables,
    resolve_wire_status,
    should_end_session,
)
from flow_schema import FlowIr, validate_flow_ir
from opentelemetry import context as otel_context
from opentelemetry.propagate import extract
from shared_types import RunRequest, RunResult
from shared_types.generated.models import AwaitExternal, Output

from app.sessions import get_session_store, scope_key_for_run

router = APIRouter(tags=["run"])


class SessionStoreLike(Protocol):
    def load(self, scope_key: str, session_id: str) -> dict[str, Any] | None: ...

    def save(
        self,
        scope_key: str,
        session_id: str,
        variables: Mapping[str, Any],
        *,
        ttl_seconds: int,
    ) -> None: ...

    def delete(self, scope_key: str, session_id: str) -> None: ...


class RunService:
    def __init__(
        self,
        adapters: AdapterRegistry | None = None,
        session_store: SessionStoreLike | None = None,
    ) -> None:
        self._adapters = adapters
        self._session_store = session_store

    def _store(self) -> SessionStoreLike | None:
        if self._session_store is not None:
            return self._session_store
        return get_session_store()

    def run(self, request: RunRequest, headers: Mapping[str, str]) -> RunResult:
        session_id = request.sessionId or str(uuid.uuid4())
        # Hosted: session active when the client supplies sessionId (playground).
        session_active = bool(request.sessionId)

        if request.flowIr is None:
            raise HTTPException(status_code=400, detail="flowIr is required")
        validation = validate_flow_ir(request.flowIr)
        if not validation.valid:
            raise HTTPException(
                status_code=400,
                detail={"message": "Invalid flowIr", "errors": validation.errors},
            )
        flow_ir = FlowIr.model_validate(validation.data)
        scope_key = scope_key_for_run(flow_id=flow_ir.flowId, version=flow_ir.version)

        variables: dict[str, Any] = dict(request.variables or {})
        store = self._store() if session_active else None
        if session_active:
            if store is None:
                raise HTTPException(
                    status_code=503,
                    detail="Session store unavailable (DATABASE_URL / session backend)",
                )
            try:
                stored = store.load(scope_key, session_id)
            except Exception as exc:  # noqa: BLE001
                raise HTTPException(
                    status_code=503,
                    detail=f"Session store load failed: {exc}",
                ) from exc
            variables = merge_session_variables(stored, variables)

        token = otel_context.attach(extract(headers))
        overlay = dict(request.secretOverlay) if request.secretOverlay else None
        try:
            with secret_overlay_scope(overlay):
                attachments = getattr(request.input, "attachments", None)
                result = execute(
                    flow_ir,
                    input_text=request.input.text,
                    variables=variables,
                    session_id=session_id,
                    adapters=self._adapters,
                    input_attachments=[
                        a.model_dump() if hasattr(a, "model_dump") else dict(a)
                        for a in (attachments or [])
                    ]
                    or None,
                )
        finally:
            otel_context.detach(token)

        if session_active and store is not None and result.status == "success":
            try:
                if should_end_session(result.variables):
                    store.delete(scope_key, session_id)
                else:
                    store.save(
                        scope_key,
                        session_id,
                        result.variables,
                        ttl_seconds=DEFAULT_TTL_SECONDS,
                    )
            except Exception as exc:  # noqa: BLE001
                raise HTTPException(
                    status_code=503,
                    detail=f"Session store persist failed: {exc}",
                ) from exc

        output_kwargs: dict[str, Any] = {}
        if result.output:
            if result.output.get("text") is not None:
                output_kwargs["text"] = result.output.get("text")
            messages = result.output.get("messages")
            if isinstance(messages, list) and messages:
                output_kwargs["messages"] = messages
        wire_status = resolve_wire_status(result.status, result.variables)
        await_payload = await_external_payload(result.variables)
        return RunResult(
            schemaVersion=request.schemaVersion,
            sessionId=session_id,
            status=wire_status,
            output=Output(**output_kwargs) if output_kwargs else None,
            error=result.error,
            traceId=result.trace_id,
            variables=result.variables or None,
            awaitExternal=AwaitExternal(**await_payload) if await_payload else None,
        )


def get_run_service() -> RunService:
    return RunService()


@router.post("/run", response_model=RunResult, response_model_exclude_none=True)
def post_run(
    request: RunRequest,
    http_request: Request,
    run_service: RunService = Depends(get_run_service),  # noqa: B008
) -> RunResult:
    return run_service.run(request, dict(http_request.headers))
