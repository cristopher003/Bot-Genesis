"""flow_executor.compiler — FlowIr -> compiled LangGraph StateGraph, plus
the per-node policy wrapper (timeout + bounded retry) that stands in for
LangGraph's native RetryPolicy.

See design.md's "Policies are enforced by our own wrapper, NOT by
LangGraph's native primitives" decision for why: `RetryPolicy`'s retry-on
predicate does not retry arbitrary adapter exceptions, its kwarg name is
version-unstable across LangGraph releases, and LangGraph has NO per-node
timeout primitive at all (`Pregel.step_timeout` is per-superstep,
async-only, undocumented). Since a timeout must be hand-rolled regardless,
splitting the two policy knobs across two mechanisms (timeout ours, retry
theirs) would make their composition an emergent property of a third
party's defaults instead of a specification this package owns and tests.
"""

from __future__ import annotations

import asyncio
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any

from flow_schema import FlowIr, FlowNode
from langgraph.graph import END, START, StateGraph

from .adapters import AdapterRegistry
from .errors import CompilationError, NodeExecutionError, is_retryable
from .nodes import NODE_EXECUTORS
from .nodes.state_branching import choose_route
from .state import FlowState, NodeTrace
from .tracing import log_event, node_span

#: Mirrors flow.ir.schema.json's generated `Policies` model defaults
#: (packages/flow-schema: timeoutMs=30000, maxRetries=1) — used only when a
#: FlowIr's `policies` block (or one of its two fields) is absent.
DEFAULT_TIMEOUT_MS = 30_000
DEFAULT_MAX_RETRIES = 1

#: LangGraph reserves these node names ("__start__"/"__end__"); a
#: FlowNode.id colliding with one would corrupt the graph rather than fail
#: loudly, so compile_flow() rejects it up front.
RESERVED_NODE_NAMES = {START, END}


@dataclass
class ExecutionContext:
    """Per-execution, mutable, NOT part of LangGraph state.

    Why `node_traces` also lives here and not only in `FlowState`: when a
    node raises after exhausting its retry budget, LangGraph aborts the
    whole graph run and `ainvoke` raises — the accumulated *state* is lost.
    This plain mutable object, closed over by every node function, survives
    the abort so a genuinely populated `ExecutionResult(status="error",
    node_traces=[...])` is possible rather than an empty one. The state
    channel is kept as well because it is what a successful run reads back.
    """

    flow_id: str
    version: str
    #: The enclosing FlowIr's wire-contract version. Carried HERE rather
    #: than passing the whole FlowIr into every node, because it is the
    #: only thing a node executor needs from the enclosing flow:
    #: coerce_config() inherits it into the candidate provider config
    #: (design.md §6/§7). One field, one purpose.
    schema_version: str
    session_id: str
    adapters: AdapterRegistry
    timeout_s: float
    max_retries: int
    traces: list[NodeTrace] = field(default_factory=list)
    subflow_depth: int = 0


#: FlowNode.type -> NodeExecutor (design.md §4). Re-homed from this module
#: into `flow_executor.nodes` in Phase 5 — see `nodes/__init__.py`'s
#: module docstring for the hand-off note. `NODE_EXECUTORS` here is an
#: IMPORTED NAME bound to the exact same dict object `nodes.NODE_EXECUTORS`
#: is bound to, so `compiler.NODE_EXECUTORS["fake"] = fake_fn` (used by
#: `test_compiler.py`/`test_policies.py` to inject fakes) continues to
#: mutate the one real dispatch table — no test changes were needed.
def _policies(flow_ir: FlowIr) -> tuple[float, int]:
    policies = flow_ir.policies
    timeout_ms = (
        DEFAULT_TIMEOUT_MS if policies is None or policies.timeoutMs is None else policies.timeoutMs
    )
    max_retries = (
        DEFAULT_MAX_RETRIES
        if policies is None or policies.maxRetries is None
        else policies.maxRetries
    )
    return timeout_ms / 1000.0, max_retries


NodeFn = Callable[[FlowState], Awaitable[dict[str, Any]]]


def _make_node_fn(node: FlowNode, flow_ir: FlowIr, ctx: ExecutionContext) -> NodeFn:
    """Wraps one FlowNode's executor with: a child span, the flow-global
    timeout+retry policy, structured logging, and trace recording.

    THIS is where Policies are enforced — not by LangGraph. See this
    module's docstring for why.
    """
    executor = NODE_EXECUTORS.get(node.type)

    async def node_fn(state: FlowState) -> dict[str, Any]:
        started = time.perf_counter()
        attempts = 0
        last_error: Exception | None = None

        with node_span(node, ctx) as span:
            # Unknown node type is NON-retryable and must not even enter
            # the retry loop: retrying a dispatch-table miss 3 times is
            # pure waste.
            if executor is None:
                raise NodeExecutionError(
                    node_id=node.id,
                    message=f"unknown node type {node.type!r}",
                    retryable=False,
                )

            for attempt in range(ctx.max_retries + 1):
                attempts = attempt + 1
                span.set_attribute("flow.node.attempt", attempts)
                log_event(
                    "node.start",
                    node_id=node.id,
                    node_type=node.type,
                    attempt=attempts,
                    ctx=ctx,
                )
                try:
                    # Timeout is PER ATTEMPT (inside the loop). Worst case
                    # per node is therefore (max_retries + 1) * timeoutMs —
                    # a documented, deliberate bound (design.md §2).
                    update = await asyncio.wait_for(
                        executor(node=node, state=state, ctx=ctx), timeout=ctx.timeout_s
                    )
                except Exception as exc:  # error-as-value is the contract, not a leak
                    last_error = exc
                    if not is_retryable(exc) or attempt == ctx.max_retries:
                        break
                    log_event(
                        "node.retry",
                        node_id=node.id,
                        attempt=attempts,
                        error=str(exc),
                        ctx=ctx,
                    )
                    continue
                else:
                    duration_ms = (time.perf_counter() - started) * 1000
                    trace: NodeTrace = {
                        "node_id": node.id,
                        "node_type": node.type,
                        "status": "success",
                        "attempts": attempts,
                        "duration_ms": duration_ms,
                        "error": None,
                    }
                    ctx.traces.append(trace)
                    log_event("node.end", node_id=node.id, duration_ms=duration_ms, ctx=ctx)
                    return {**update, "node_traces": {node.id: trace}}

            duration_ms = (time.perf_counter() - started) * 1000
            message = str(last_error) if last_error else "node failed"
            ctx.traces.append(
                {
                    "node_id": node.id,
                    "node_type": node.type,
                    "status": "error",
                    "attempts": attempts,
                    "duration_ms": duration_ms,
                    "error": message,
                }
            )
            log_event("node.error", node_id=node.id, attempts=attempts, error=message, ctx=ctx)
            raise NodeExecutionError(
                node_id=node.id, message=message, retryable=False
            ) from last_error

    # LangGraph keys nodes by the name passed to add_node, but a readable
    # __name__ makes its internal errors and any traceback point at the flow.
    node_fn.__name__ = f"flow_node__{node.id}"
    return node_fn


def compile_flow(flow_ir: FlowIr, ctx: ExecutionContext) -> Any:
    """FlowIr -> compiled LangGraph. Raises CompilationError (never a raw
    LangGraph error) so executor.py has exactly one failure taxonomy to map.
    """
    if not flow_ir.nodes:
        # A flow that executes nothing is a misconfiguration, not a
        # success. Returning a fake-success empty result is the
        # silent-placeholder anti-pattern this codebase consistently
        # rejects.
        raise CompilationError("flow has no executable nodes")

    ids = [n.id for n in flow_ir.nodes]
    if len(set(ids)) != len(ids):
        # flow.ir.schema.json does NOT enforce node-id uniqueness;
        # duplicate ids are schema-valid and would make add_node() blow up
        # mid-build.
        raise CompilationError("duplicate FlowNode.id values")
    collisions = set(ids) & RESERVED_NODE_NAMES
    if collisions:
        raise CompilationError(
            f"FlowNode.id collides with a reserved LangGraph name: {sorted(collisions)}"
        )

    known = set(ids)
    by_id = {node.id: node for node in flow_ir.nodes}
    outgoing: dict[str, list[Any]] = {node_id: [] for node_id in ids}
    incoming: dict[str, int] = {node_id: 0 for node_id in ids}
    edge_keys: set[tuple[str, str, str, str]] = set()
    for edge in flow_ir.edges:
        # NOTE the trailing underscore: `from` is a Python keyword, so the
        # generated Pydantic model is `from_` with alias "from".
        source, target = edge.from_.node, edge.to.node
        if source not in known or target not in known:
            raise CompilationError(f"edge references unknown node: {source} -> {target}")
        if edge.from_.port not in (by_id[source].outputs or []):
            raise CompilationError(f"edge references unknown output port: {source}.{edge.from_.port}")
        if edge.to.port not in (by_id[target].inputs or []):
            raise CompilationError(f"edge references unknown input port: {target}.{edge.to.port}")
        key = (source, edge.from_.port, target, edge.to.port)
        if key in edge_keys:
            raise CompilationError(f"duplicate route: {source}.{edge.from_.port} -> {target}")
        edge_keys.add(key)
        outgoing[source].append(edge)
        incoming[target] += 1
        if incoming[target] > 1 and by_id[target].type not in {"merge", "loop"}:
            raise CompilationError(
                f"node {target!r} has multiple inbound routes; only merge/loop support joins"
            )

    # Cycles are legal only through loop continue-edges: strip every edge
    # that targets a loop, then the remainder MUST be a DAG.
    loop_ids = {node.id for node in flow_ir.nodes if node.type == "loop"}
    adjacency = {
        node_id: [
            edge.to.node
            for edge in edges
            if edge.to.node not in loop_ids
        ]
        for node_id, edges in outgoing.items()
    }
    visiting: set[str] = set()
    visited: set[str] = set()

    def visit(node_id: str) -> None:
        if node_id in visiting:
            raise CompilationError(f"flow contains a cycle through node {node_id!r}")
        if node_id in visited:
            return
        visiting.add(node_id)
        for target in adjacency[node_id]:
            visit(target)
        visiting.remove(node_id)
        visited.add(node_id)

    for node_id in ids:
        visit(node_id)

    entries = [node_id for node_id in ids if incoming[node_id] == 0]
    if len(entries) != 1:
        raise CompilationError(f"flow must have exactly one entry node; found {len(entries)}")

    builder = StateGraph(FlowState)
    for node in flow_ir.nodes:
        builder.add_node(node.id, _make_node_fn(node, flow_ir, ctx))

    for node in flow_ir.nodes:
        edges = outgoing[node.id]
        if node.type in {"if_else", "switch", "loop"}:
            route_map: dict[str, str] = {}
            for edge in edges:
                if edge.from_.port in route_map:
                    raise CompilationError(
                        f"branch route {node.id}.{edge.from_.port} is connected more than once"
                    )
                if by_id[edge.to.node].type == "merge":
                    raise CompilationError(
                        f"branch node {node.id!r} cannot target merge {edge.to.node!r} directly; "
                        "insert an intermediate node on each path"
                    )
                route_map[edge.from_.port] = edge.to.node
            expected = set(node.outputs or [])
            if node.type == "if_else" and expected != {"true", "false"}:
                raise CompilationError("if_else outputs must be exactly ['true', 'false']")
            if node.type == "loop" and expected != {"body", "done"}:
                raise CompilationError("loop outputs must be exactly ['body', 'done']")
            if node.type == "switch":
                case_routes = [case.get("route") for case in node.config.get("cases", [])]
                if any(not isinstance(route_name, str) for route_name in case_routes):
                    raise CompilationError(f"switch node {node.id!r} has an invalid case route")
                if len(set(case_routes)) != len(case_routes):
                    raise CompilationError(f"switch node {node.id!r} has duplicate case routes")
                if "default" in case_routes:
                    # "default" is the always-present implicit fallback port;
                    # a set() union below would silently swallow a
                    # duplicate-with-the-implicit-port collision otherwise.
                    raise CompilationError(
                        f"switch node {node.id!r} cannot declare a case route named 'default'"
                    )
                configured = {*case_routes, "default"}
                if expected != configured:
                    raise CompilationError(
                        f"switch node {node.id!r} outputs must match cases plus default"
                    )
            if set(route_map) != expected:
                missing = sorted(expected - set(route_map))
                extra = sorted(set(route_map) - expected)
                raise CompilationError(
                    f"branch node {node.id!r} has incomplete routes; missing={missing}, extra={extra}"
                )

            def route(state: FlowState, branch_node: FlowNode = node) -> str:
                return choose_route(branch_node, state)

            builder.add_conditional_edges(node.id, route, route_map)
        elif node.type == "fork":
            branches = node.config.get("branches") if isinstance(node.config, dict) else None
            if not isinstance(branches, list) or not branches:
                raise CompilationError(f"fork node {node.id!r} requires non-empty branches")
            if any(not isinstance(name, str) for name in branches):
                raise CompilationError(f"fork node {node.id!r} has invalid branch names")
            if len(set(branches)) != len(branches):
                raise CompilationError(f"fork node {node.id!r} has duplicate branches")
            expected = set(node.outputs or [])
            if expected != set(branches):
                raise CompilationError(
                    f"fork node {node.id!r} outputs must match config.branches"
                )
            route_map: dict[str, str] = {}
            for edge in edges:
                if edge.from_.port in route_map:
                    raise CompilationError(
                        f"fork route {node.id}.{edge.from_.port} is connected more than once"
                    )
                route_map[edge.from_.port] = edge.to.node
            if set(route_map) != expected:
                missing = sorted(expected - set(route_map))
                raise CompilationError(
                    f"fork node {node.id!r} has incomplete routes; missing={missing}"
                )
            for target in route_map.values():
                # Inbound edges into merge are wired as a multi-source barrier below.
                if by_id[target].type == "merge":
                    continue
                builder.add_edge(node.id, target)
        else:
            if len(edges) > 1:
                raise CompilationError(
                    f"node {node.id!r} fans out; parallel fan-out is not supported"
                )
            if edges:
                target = edges[0].to.node
                if by_id[target].type != "merge":
                    builder.add_edge(node.id, target)
            else:
                builder.add_edge(node.id, END)

    # LangGraph multi-source barrier: merge waits for every distinct predecessor.
    for node in flow_ir.nodes:
        if node.type != "merge":
            continue
        expected = node.config.get("expectedInputs") if isinstance(node.config, dict) else None
        mode = node.config.get("mode") if isinstance(node.config, dict) else None
        if not isinstance(expected, list) or not expected or mode != "all":
            raise CompilationError(
                f"merge node {node.id!r} requires expectedInputs and mode 'all'"
            )
        if set(node.inputs or []) != set(expected):
            raise CompilationError(
                f"merge node {node.id!r} inputs must match config.expectedInputs"
            )
        preds_by_port: dict[str, str] = {}
        for edge in flow_ir.edges:
            if edge.to.node != node.id:
                continue
            if edge.to.port in preds_by_port:
                raise CompilationError(
                    f"merge port {node.id}.{edge.to.port} has multiple inbound edges"
                )
            preds_by_port[edge.to.port] = edge.from_.node
        if set(preds_by_port) != set(expected):
            missing = sorted(set(expected) - set(preds_by_port))
            raise CompilationError(
                f"merge node {node.id!r} missing inbound ports: {missing}"
            )
        predecessors = list(preds_by_port.values())
        if len(set(predecessors)) != len(predecessors):
            raise CompilationError(
                f"merge node {node.id!r} requires distinct predecessor nodes per input"
            )
        builder.add_edge(predecessors, node.id)

    builder.add_edge(START, entries[0])

    return builder.compile()
