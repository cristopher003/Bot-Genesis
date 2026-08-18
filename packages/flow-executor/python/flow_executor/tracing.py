"""flow_executor.tracing — span helpers + structured JSON stdout logging
(design.md §12, specs/flow-execution "Observability Per Node").

`get_tracer()` is safe to call at import time even before any app has
called `observability.init_observability()`: the OTel API returns a no-op
tracer/span until a real TracerProvider is registered, so this module's
context managers are always safe to use, in tests and in production alike.
"""

from __future__ import annotations

import json
import logging
from collections.abc import Iterator
from contextlib import contextmanager
from typing import TYPE_CHECKING

from flow_schema import FlowIr, FlowNode
from observability import get_tracer
from opentelemetry import trace as trace_api
from opentelemetry.trace import Span

if TYPE_CHECKING:
    from .compiler import ExecutionContext

_logger = logging.getLogger("flow_executor")
_tracer = get_tracer("flow_executor", "0.1.0")


def current_trace_id() -> str | None:
    """Hex trace id of the current span, or None if no valid context."""
    span = trace_api.get_current_span()
    ctx = span.get_span_context()
    if ctx is None or not ctx.is_valid:
        return None
    return format(ctx.trace_id, "032x")


@contextmanager
def flow_span(flow_ir: FlowIr, ctx: ExecutionContext) -> Iterator[Span]:
    """The root `flow.execute` span for one execution — opened BEFORE
    compile_flow() so even a CompilationError still yields a real trace_id
    (specs/flow-execution requires trace_id populated on EVERY error path).
    """
    with _tracer.start_as_current_span(
        "flow.execute",
        attributes={
            "flow.flow_id": flow_ir.flowId,
            "flow.version": flow_ir.version,
            "flow.session_id": ctx.session_id,
            "flow.node_count": len(flow_ir.nodes),
        },
    ) as span:
        yield span


@contextmanager
def node_span(node: FlowNode, ctx: ExecutionContext) -> Iterator[Span]:
    """One child span per node dispatch. Child-of-root parenting works
    because start_as_current_span uses contextvars, and asyncio COPIES the
    context at task creation — LangGraph spawns node tasks while the root
    span is current, so each node span parents correctly even across
    parallel branches.
    """
    with _tracer.start_as_current_span(
        "flow.node",
        attributes={
            "flow.flow_id": ctx.flow_id,
            "flow.version": ctx.version,
            "flow.session_id": ctx.session_id,
            "flow.node_id": node.id,
            "flow.node_type": node.type,
        },
    ) as span:
        yield span


def log_event(event: str, *, ctx: ExecutionContext, **fields: object) -> None:
    """One JSON object per line on stdout. NEVER carries a resolved secret,
    a provider config value, or audio bytes — only ids, types, durations,
    counts and error strings (whose only secret-adjacent content is an env
    var NAME, which is public by construction — ADR-0009).
    """
    payload: dict[str, object] = {
        "event": event,
        "flow_id": ctx.flow_id,
        "version": ctx.version,
        "session_id": ctx.session_id,
        **fields,
    }
    trace_id = current_trace_id()
    if trace_id is not None:
        payload["trace_id"] = trace_id
    _logger.info(json.dumps(payload, default=str))
