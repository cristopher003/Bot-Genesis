"""Bounded ``loop`` and nested ``subflow`` executors."""

from __future__ import annotations

from copy import deepcopy
from typing import TYPE_CHECKING, Any

from flow_schema import FlowIr, FlowNode

from ..errors import ConfigValidationError, NodeExecutionError
from ..state import FlowState
from .state_branching import evaluate_condition

if TYPE_CHECKING:
    from ..compiler import ExecutionContext


def _counters(variables: dict[str, Any]) -> dict[str, Any]:
    raw = variables.get("_loopCounters")
    return dict(raw) if isinstance(raw, dict) else {}


def _decisions(variables: dict[str, Any]) -> dict[str, Any]:
    raw = variables.get("_loopDecisions")
    return dict(raw) if isinstance(raw, dict) else {}


async def execute_loop(
    *, node: FlowNode, state: FlowState, ctx: ExecutionContext
) -> dict[str, Any]:
    del ctx
    config = node.config if isinstance(node.config, dict) else {}
    max_iterations = config.get("maxIterations")
    condition = config.get("condition")
    if not isinstance(max_iterations, int) or isinstance(max_iterations, bool):
        raise ConfigValidationError(
            f"node {node.id!r}: loop.config.maxIterations must be an integer"
        )
    if max_iterations < 1 or max_iterations > 100:
        raise ConfigValidationError(
            f"node {node.id!r}: loop.config.maxIterations must be in 1..100"
        )
    if not isinstance(condition, dict):
        raise ConfigValidationError(f"node {node.id!r}: loop.config.condition is required")

    variables = deepcopy(state["variables"])
    counters = _counters(variables)
    decisions = _decisions(variables)
    current = counters.get(node.id, 0)
    if not isinstance(current, int) or isinstance(current, bool):
        current = 0

    try:
        cond_ok = evaluate_condition(condition, state)
    except (KeyError, TypeError, ValueError) as exc:
        raise NodeExecutionError(
            node_id=node.id, message=f"invalid loop condition: {exc}", retryable=False
        ) from exc

    if current < max_iterations and cond_ok:
        counters[node.id] = current + 1
        decisions[node.id] = "body"
    else:
        counters.pop(node.id, None)
        decisions[node.id] = "done"

    variables["_loopCounters"] = counters
    variables["_loopDecisions"] = decisions
    return {"variables": variables}


async def execute_subflow(
    *, node: FlowNode, state: FlowState, ctx: ExecutionContext
) -> dict[str, Any]:
    config = node.config if isinstance(node.config, dict) else {}
    schema_version = config.get("schemaVersion")
    nodes = config.get("nodes")
    edges = config.get("edges")
    max_depth = config.get("maxDepth", 3)
    if schema_version not in {"2026-01", "2026-02"}:
        raise ConfigValidationError(f"node {node.id!r}: subflow.schemaVersion invalid")
    if not isinstance(nodes, list) or not nodes or len(nodes) > 20:
        raise ConfigValidationError(f"node {node.id!r}: subflow.nodes must have 1..20 items")
    if not isinstance(edges, list):
        raise ConfigValidationError(f"node {node.id!r}: subflow.edges must be an array")
    if not isinstance(max_depth, int) or isinstance(max_depth, bool) or not 1 <= max_depth <= 5:
        raise ConfigValidationError(f"node {node.id!r}: subflow.maxDepth must be 1..5")

    next_depth = ctx.subflow_depth + 1
    if next_depth > max_depth:
        raise NodeExecutionError(
            node_id=node.id,
            message=f"subflow depth {next_depth} exceeds maxDepth {max_depth}",
            retryable=False,
        )

    nested = FlowIr.model_validate(
        {
            "schemaVersion": schema_version,
            "flowId": f"{ctx.flow_id}:{node.id}",
            "version": ctx.version,
            "nodes": nodes,
            "edges": edges,
        }
    )

    # Lazy import avoids circular dependency (executor -> nodes -> executor).
    from ..executor import aexecute

    result = await aexecute(
        nested,
        input_text=state["current_text"],
        variables=dict(state["variables"]),
        session_id=ctx.session_id,
        adapters=ctx.adapters,
        subflow_depth=next_depth,
    )
    if result.status != "success":
        raise NodeExecutionError(
            node_id=node.id,
            message=f"subflow failed: {result.error}",
            retryable=False,
        )
    text = ""
    if isinstance(result.output, dict) and isinstance(result.output.get("text"), str):
        text = result.output["text"]
    return {
        "current_text": text,
        "variables": dict(result.variables or {}),
    }
