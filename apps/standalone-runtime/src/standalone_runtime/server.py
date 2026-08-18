"""Persistent FastAPI service for one validated exported bundle."""

from __future__ import annotations

import json
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse
from shared_types import RunRequest, RunResult

from . import __version__

# Side-effect import: registers the "whatsapp" channel port (see
# whatsapp/__init__.py) before mount_channels() below ever runs.
from . import whatsapp as _whatsapp_channel  # noqa: F401
from .channels import mount_channels
from .errors import BundleLoadError
from .execution import list_waiting_for_bundle, run_bundle
from .loader import LoadedBundle, load_bundle
from .observability import (
    Timer,
    attach_trace_context,
    bootstrap_observability,
    detach_trace_context,
    record_run,
)
from .plugins import ensure_plugins_loaded
from flow_executor import PluginLoadError

_WEBCHAT_PATH = Path(__file__).with_name("static") / "webchat.html"


def _bundle(request: Request) -> LoadedBundle:
    bundle = getattr(request.app.state, "bundle", None)
    if bundle is None:
        raise HTTPException(status_code=503, detail="Bundle is not loaded")
    return bundle


def _status_value(result: RunResult) -> str:
    status = result.status
    return status.value if hasattr(status, "value") else str(status)


def create_app(
    bundle_dir: str | Path,
    *,
    trace_exporter: object | None = None,
) -> FastAPI:
    """Create an app whose startup is a fail-closed bundle validation gate.

    Startup (the lifespan below, run once when uvicorn/TestClient enters the
    app context) re-validates everything `loader.load_bundle` checks — the
    four canonical files, `manifest.requiredEnv` against the real process
    environment, `manifest.runtime.minVersion` against the installed
    `__version__`, and Canvas<->FlowIR structural equivalence — so a bundle
    that would fail `bot-genesis-run validate` can never come up as a
    server either. On failure, the same structured diagnostics the CLI
    prints (code/message/field/path per issue) go to stderr before the ASGI
    app fails to start, so the actionable detail is not lost.

    ``trace_exporter`` is a test DI hook (in-memory SpanExporter); production
    callers omit it and use the OTLP endpoint from env / default.
    """
    resolved_bundle_dir = Path(bundle_dir)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        handle = bootstrap_observability(trace_exporter=trace_exporter)
        app.state.observability = handle
        try:
            try:
                ensure_plugins_loaded()
                bundle = load_bundle(resolved_bundle_dir)
            except PluginLoadError as error:
                print(json.dumps({"message": str(error)}, indent=2, ensure_ascii=False), file=sys.stderr)
                raise
            except BundleLoadError as error:
                print(json.dumps(error.to_dict(), indent=2, ensure_ascii=False), file=sys.stderr)
                raise
            app.state.bundle = bundle
            mount_channels(app, bundle)
            yield
        finally:
            handle.shutdown()

    app = FastAPI(
        title="Bot Genesis Standalone Runtime",
        description="Persistent API and webchat for one canonical exported bundle.",
        version=__version__,
        lifespan=lifespan,
    )

    @app.get("/", response_class=HTMLResponse, include_in_schema=False)
    def webchat() -> HTMLResponse:
        return HTMLResponse(_WEBCHAT_PATH.read_text(encoding="utf-8"))

    @app.get("/health")
    def health(request: Request) -> dict[str, object]:
        bundle = _bundle(request)
        return {
            "status": "ok",
            "botId": bundle.manifest.botId,
            "name": bundle.manifest.name,
            "version": bundle.manifest.version,
            # Not part of manifest.schema.json (flowId lives on FlowIr, see
            # design.md's Canvas/FlowIR split) but exposed here so the static
            # webchat.html — which cannot import Python and has no other way
            # to learn it — can build a valid RunRequest for POST /run.
            "flowId": bundle.flow_ir.flowId,
            "runtimeVersion": __version__,
            "channels": [
                channel.value if hasattr(channel, "value") else str(channel)
                for channel in bundle.manifest.channels
            ],
        }

    @app.get("/ready")
    def ready(request: Request) -> dict[str, object]:
        """Readiness probe: bundle loaded and channels mounted."""
        _bundle(request)
        return {"status": "ready"}

    @app.get("/sessions/waiting")
    def sessions_waiting(request: Request) -> dict[str, object]:
        """List HITL waiting sessions for this bot (manifest.botId scope)."""
        bundle = _bundle(request)
        return {"items": list_waiting_for_bundle(bundle)}

    @app.post("/run", response_model=RunResult, response_model_exclude_none=True)
    def run(payload: RunRequest, request: Request) -> RunResult:
        bundle = _bundle(request)
        if payload.flowIr is not None:
            raise HTTPException(status_code=400, detail="flowIr must be omitted; it is loaded from BUNDLE_DIR")
        if payload.secretOverlay is not None:
            raise HTTPException(status_code=400, detail="secretOverlay is not accepted by standalone runtime")
        if payload.flowId != bundle.flow_ir.flowId or payload.version != bundle.flow_ir.version:
            raise HTTPException(
                status_code=409,
                detail={
                    "message": "Request target does not match loaded bundle",
                    "expectedFlowId": bundle.flow_ir.flowId,
                    "expectedVersion": bundle.flow_ir.version,
                },
            )
        attachments = getattr(payload.input, "attachments", None)
        timer = Timer()
        token = attach_trace_context(dict(request.headers))
        try:
            result = run_bundle(
                bundle,
                input_text=payload.input.text,
                variables=payload.variables,
                session_id=payload.sessionId,
                input_attachments=[
                    a.model_dump() if hasattr(a, "model_dump") else dict(a) for a in (attachments or [])
                ]
                or None,
            )
        finally:
            detach_trace_context(token)
        record_run(
            status=_status_value(result),
            duration_ms=timer.ms(),
            session_id=result.sessionId,
            trace_id=result.traceId,
        )
        return result

    return app
