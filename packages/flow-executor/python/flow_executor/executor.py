"""flow_executor.executor — the Flow IR execution contract, REAL
implementation (design.md §3).

Why this package exists at all (unchanged from the stub era — see
design.md's "RESOLVED (user decision)" changelog entry): `apps/runtime-api`
(in-platform execution) and `apps/standalone-runtime` (exported,
independently-deployable bundle) MUST execute a given `FlowIr` identically
— that's the export-first differentiator (ADR-0002). A shared
`packages/flow-executor` Python package, consumed by both apps as a normal
uv-workspace path dependency, is the only option that doesn't couple the
supposedly-independent `standalone-runtime` to `runtime-api`'s internals.
See `tests/test_regression_single_executor.py` (in `apps/runtime-api`) for
the identity-check regression guard against the two apps silently
drifting onto divergent copies of this function.

The LangGraph-vs-custom-interpreter question the stub deliberately left
open is RESOLVED: LangGraph, via a bounded `FlowIr -> StateGraph` compiler
(`compiler.py`) — see design.md's "LangGraph as the execution substrate"
decision for the full reasoning and the rejected alternatives. LangGraph
is a strictly internal dependency: it appears in exactly `compiler.py` and
this module, and no LangGraph type crosses the `execute()`/`aexecute()`
boundary.

**Load-bearing decision (design.md §"execute() grows keyword-only
parameters")**: `execute(flow_ir)` still works, positionally, verbatim —
every new capability arrives as a keyword-only parameter with a default.
That is *why* `apps/standalone-runtime` needs zero source diffs and why
`test_regression_single_executor.py`'s identity guard stays green.
"""

from __future__ import annotations

import asyncio
import contextvars
import uuid
from collections.abc import Coroutine, Mapping
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from typing import Any, Literal, TypeVar

from flow_schema import FlowIr
from opentelemetry.trace import Status, StatusCode

from .adapters import AdapterRegistry
from .compiler import ExecutionContext, _policies, compile_flow
from .state import JSONValue
from .tracing import flow_span, log_event

T = TypeVar("T")


@dataclass
class ExecutionResult:
    """Outcome of executing a `FlowIr` to completion (or failure).

    Shape is deliberately informed by `shared_types.RunResult` (the `/run`
    endpoint's response contract, PRD Épica 5) so `apps/runtime-api` can
    construct a `RunResult` directly from this value without reshaping
    data: `status` maps to `RunResult.status`, `output` maps to
    `RunResult.output` (e.g. `{"text": "..."}`), `error` maps to
    `RunResult.error`, `trace_id` maps to `RunResult.traceId` (ADR-0008
    trace correlation across the runtime-api/standalone-runtime <->
    studio-web/control-plane-api boundary).

    NOT the same class as `shared_types.RunResult` on purpose: this type is
    the internal executor-level result (Python-native `snake_case`, no
    `schemaVersion`/wire-format concerns); the HTTP layer (`apps/runtime-api`'s
    `/run` endpoint, Phase 7) is responsible for translating an
    `ExecutionResult` into a `RunResult` for the wire, and for filling in
    `sessionId` / `schemaVersion` (request-scoped concerns this
    executor-level type has no business knowing about). **Shape is
    UNCHANGED from the stub era** — this real implementation was designed
    around that constraint (design.md §3), not the other way around.
    """

    status: Literal["success", "error"]
    output: dict[str, Any] | None = None
    error: str | None = None
    trace_id: str | None = None
    node_traces: list[dict[str, Any]] = field(default_factory=list)
    # Final FlowState.variables for multi-turn inspection / session persist.
    # Additive — callers that ignore it keep working.
    variables: dict[str, Any] = field(default_factory=dict)


def _recursion_limit(flow_ir: FlowIr) -> int:
    """Bound LangGraph steps by node count × max loop iterations."""
    max_iter = 1
    for node in flow_ir.nodes:
        if node.type != "loop":
            continue
        config = node.config if isinstance(node.config, dict) else {}
        value = config.get("maxIterations", 1)
        if isinstance(value, int) and not isinstance(value, bool):
            max_iter = max(max_iter, value)
    return len(flow_ir.nodes) * max_iter + 8


async def aexecute(
    flow_ir: FlowIr,
    *,
    input_text: str = "",
    input_audio: bytes | None = None,
    variables: Mapping[str, JSONValue] | None = None,
    session_id: str | None = None,
    adapters: AdapterRegistry | None = None,
    subflow_depth: int = 0,
    input_attachments: list[dict[str, Any]] | None = None,
) -> ExecutionResult:
    """Async entry point. Compiles `flow_ir` into a LangGraph `StateGraph`
    (`compiler.compile_flow`), drives it with `.ainvoke()`, and maps the
    outcome into an `ExecutionResult`. **Never raises** for a schema-valid
    `FlowIr` — every failure mode (compilation error, unknown node type,
    unknown provider, adapter failure, HTTP-tool failure, timeout,
    `GraphRecursionError` from a cyclic edge list) is caught by the single
    `except Exception` below and mapped to
    `ExecutionResult(status="error", ...)` — this IS the contract
    (specs/flow-execution "Error-as-Value Result Mapping").

    `adapters=None` resolves to a bare `AdapterRegistry()` — every field on
    that frozen dataclass already carries its own default-factory
    (`DEFAULT_LLM_ADAPTERS` etc.), so there is no separate
    `default_registry()` helper to call. This is simultaneously the
    production default and the test DI seam, mirroring
    `init_observability(trace_exporter=...)`.
    """
    timeout_s, max_retries = _policies(flow_ir)
    initial_variables: dict[str, Any] = dict(variables or {})
    if input_attachments:
        # Metadata only — never bytes (same privacy posture as audio traces).
        initial_variables["_attachments"] = [
            dict(item) for item in input_attachments if isinstance(item, dict)
        ]
    ctx = ExecutionContext(
        flow_id=flow_ir.flowId,
        version=flow_ir.version,
        # flow_ir.schemaVersion is a generated Enum member (models.py's
        # `SchemaVersion`/`FlowIrSchemaVersion`, added for the 2026-02
        # control-node revision), not a plain str — but ExecutionContext.
        # schema_version IS typed/used as a plain str downstream (notably
        # config.py's coerce_config, which SPREADS it verbatim into a dict
        # later validated against provider-contracts' `Literal["2026-01"]`
        # schemaVersion field; an Enum member there is not literal-equal to
        # the string and fails validation). `.value` unwraps it; `getattr`
        # keeps this working if schemaVersion is ever a plain str again.
        schema_version=getattr(flow_ir.schemaVersion, "value", flow_ir.schemaVersion),
        session_id=session_id or str(uuid.uuid4()),
        adapters=adapters or AdapterRegistry(),
        timeout_s=timeout_s,
        max_retries=max_retries,
        subflow_depth=subflow_depth,
    )

    # The root span is opened BEFORE compilation so a CompilationError
    # still yields a real trace_id — specs/flow-execution requires
    # trace_id to be populated on EVERY error path, not just node-execution
    # failures.
    with flow_span(flow_ir, ctx) as root:
        trace_id = format(root.get_span_context().trace_id, "032x")
        try:
            compiled = compile_flow(flow_ir, ctx)
            final_state = await compiled.ainvoke(
                {
                    "input_text": input_text,
                    "input_audio": input_audio,
                    "variables": initial_variables,
                    "session_id": ctx.session_id,
                    "current_text": input_text,
                    "audio": None,
                    "outbound_messages": [],
                    "node_traces": {},
                    "failures": [],
                },
                config={"recursion_limit": _recursion_limit(flow_ir)},
            )
        except Exception as exc:  # noqa: BLE001 -- error-as-value is the contract
            # THE contract: aexecute()/execute() never raise for a
            # schema-valid FlowIr. This includes GraphRecursionError
            # (cyclic edges), CompilationError, NodeExecutionError, and
            # anything a provider SDK invents.
            root.set_status(Status(StatusCode.ERROR, str(exc)))
            log_event("flow.error", error=str(exc), ctx=ctx)
            return ExecutionResult(
                status="error",
                error=str(exc),
                trace_id=trace_id,
                node_traces=list(ctx.traces),
                variables={},
            )

    final_variables = final_state.get("variables") or {}
    if not isinstance(final_variables, dict):
        final_variables = {}
    messages = final_state.get("outbound_messages") or []
    if not isinstance(messages, list):
        messages = []
    output: dict[str, Any] = {"text": final_state.get("current_text", "")}
    if messages:
        output["messages"] = messages
    return ExecutionResult(
        status="success",
        output=output,
        trace_id=trace_id,
        node_traces=list(ctx.traces),
        variables=dict(final_variables),
    )


def _run_blocking(coro: Coroutine[Any, Any, T]) -> T:
    """Runs `coro` to completion from synchronous code, whether or not an
    event loop is already running on the calling thread (design.md
    "the engine is async internally; execute() stays synchronous").

    The common path (`apps/runtime-api`'s `/run` handler is `def`, not
    `async def`, so Starlette runs it in a threadpool with no running
    loop) hits `asyncio.run(coro)` directly. The fallback exists so a
    FUTURE `async def` handler does not deadlock `asyncio.run()` by
    calling it from inside an already-running loop.
    """
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(coro)  # normal path: no loop on this thread
    # A loop is already running here. asyncio.run() would raise. Hand the
    # coroutine to a private thread WITH A COPY OF THE CURRENT CONTEXT, so
    # the OTel context attached by a future async caller survives the
    # thread hop (contextvars are NOT inherited by threads automatically).
    context = contextvars.copy_context()
    with ThreadPoolExecutor(max_workers=1) as pool:
        return pool.submit(lambda: context.run(asyncio.run, coro)).result()


def execute(flow_ir: FlowIr, **kwargs: Any) -> ExecutionResult:
    """Synchronous entry point. Signature is UNCHANGED positionally —
    `execute(flow_ir)` still works, verbatim, which is why
    `apps/standalone-runtime` needs zero source diffs and why
    `test_regression_single_executor.py`'s identity guard stays green
    (ADR-0002). Every new capability (`input_text`, `input_audio`,
    `variables`, `session_id`, `adapters`) arrives as a keyword-only
    parameter with a default — see this module's docstring.

    Args:
        flow_ir: a validated `flow_schema.FlowIr` instance (callers should
            gate-validate with `flow_schema.validate_flow_ir` before
            constructing this, per design.md's Validation Strategy).
        **kwargs: forwarded verbatim to `aexecute()` — `input_text`,
            `input_audio`, `variables`, `session_id`, `adapters`.
    """
    return _run_blocking(aexecute(flow_ir, **kwargs))
