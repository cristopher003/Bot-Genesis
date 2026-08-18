"""HTTP observability helpers for the standalone serve process."""

from __future__ import annotations

import json
import logging
import os
import time
from collections.abc import Mapping
from typing import Any

from observability import DEFAULT_OTLP_ENDPOINT, get_meter, init_observability
from opentelemetry import context as otel_context
from opentelemetry.propagate import extract

from . import __version__

_logger = logging.getLogger("standalone_runtime")

_run_counter = None
_run_duration = None


def resolve_otlp_endpoint() -> str:
    return (
        os.environ.get("OTEL_EXPORTER_OTLP_ENDPOINT")
        or os.environ.get("OTEL_EXPORTER_OTLP_TRACES_ENDPOINT")
        or DEFAULT_OTLP_ENDPOINT
    ).rstrip("/")


def resolve_service_name() -> str:
    return os.environ.get("OTEL_SERVICE_NAME") or "standalone-runtime"


def bootstrap_observability(*, trace_exporter: Any | None = None):
    """Init OTel once for `serve`. Optional ``trace_exporter`` for tests."""
    global _run_counter, _run_duration
    handle = init_observability(
        service_name=resolve_service_name(),
        service_version=__version__,
        otlp_endpoint=resolve_otlp_endpoint(),
        trace_exporter=trace_exporter,
    )
    meter = get_meter("standalone_runtime", __version__)
    _run_counter = meter.create_counter(
        "standalone.run.requests",
        unit="1",
        description="POST /run completions by status",
    )
    _run_duration = meter.create_histogram(
        "standalone.run.duration",
        unit="ms",
        description="POST /run wall duration in milliseconds",
    )
    return handle


def record_run(
    *,
    status: str,
    duration_ms: float,
    session_id: str | None,
    trace_id: str | None,
    path: str = "/run",
) -> None:
    """Emit structured request log + OTel metrics for one /run."""
    payload: dict[str, object] = {
        "event": "http.run",
        "path": path,
        "status": status,
        "duration_ms": round(duration_ms, 2),
    }
    if session_id:
        payload["session_id"] = session_id
    if trace_id:
        payload["trace_id"] = trace_id
    _logger.info(json.dumps(payload, default=str))
    attrs = {"status": status, "path": path}
    if _run_counter is not None:
        _run_counter.add(1, attrs)
    if _run_duration is not None:
        _run_duration.record(duration_ms, attrs)


def attach_trace_context(headers: Mapping[str, str]):
    """Attach W3C trace context from inbound headers; return detach token."""
    return otel_context.attach(extract(headers))


def detach_trace_context(token: object) -> None:
    otel_context.detach(token)


class Timer:
    def __init__(self) -> None:
        self._start = time.perf_counter()

    def ms(self) -> float:
        return (time.perf_counter() - self._start) * 1000.0
