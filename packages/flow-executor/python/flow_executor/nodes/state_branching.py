"""Safe state mutation and structured condition evaluation for FlowIR 2026-02."""

from __future__ import annotations

from copy import deepcopy
from typing import Any

from flow_schema import FlowNode

from ..errors import NodeExecutionError
from ..state import FlowState, JSONValue

_MISSING = object()
_MAX_DEPTH = 20


def _fail(node_id: str, message: str) -> NodeExecutionError:
    return NodeExecutionError(node_id=node_id, message=message, retryable=False)


def _resolve_ref(ref: dict[str, Any], state: FlowState) -> JSONValue | object:
    source = ref.get("source")
    if source == "input":
        return state["input_text"]
    if source == "text":
        return state["current_text"]
    if source != "variables":
        return _MISSING
    current: JSONValue | object = state["variables"]
    for segment in str(ref.get("path", "")).split("."):
        if not isinstance(current, dict) or segment not in current:
            return _MISSING
        current = current[segment]
    return current


def resolve_operand(operand: dict[str, Any], state: FlowState) -> JSONValue | object:
    if operand.get("kind") == "literal":
        return operand.get("value")
    if operand.get("kind") == "reference" and isinstance(operand.get("ref"), dict):
        return _resolve_ref(operand["ref"], state)
    return _MISSING


def _json_equal(left: object, right: object) -> bool:
    if left is _MISSING or right is _MISSING:
        return False
    if isinstance(left, bool) or isinstance(right, bool):
        return type(left) is type(right) and left == right
    if isinstance(left, (int, float)) and isinstance(right, (int, float)):
        return left == right
    return type(left) is type(right) and left == right


def evaluate_condition(condition: dict[str, Any], state: FlowState, depth: int = 0) -> bool:
    if depth >= _MAX_DEPTH:
        raise ValueError("condition nesting exceeds safe limit")
    op = condition.get("op")
    if op in {"and", "or"}:
        children = condition.get("conditions", [])
        values = (evaluate_condition(child, state, depth + 1) for child in children)
        return all(values) if op == "and" else any(values)
    if op == "not":
        operand = condition.get("operand")
        return not evaluate_condition(operand, state, depth + 1)
    if op in {"exists", "is_truthy"}:
        value = resolve_operand(condition.get("operand", {}), state)
        return value is not _MISSING if op == "exists" else value is not _MISSING and bool(value)

    left = resolve_operand(condition.get("left", {}), state)
    right = resolve_operand(condition.get("right", {}), state)
    if op == "eq":
        return _json_equal(left, right)
    if op == "neq":
        return not _json_equal(left, right)
    if left is _MISSING or right is _MISSING:
        return False
    if op in {"lt", "lte", "gt", "gte"}:
        comparable = (
            isinstance(left, str)
            and isinstance(right, str)
            or isinstance(left, (int, float))
            and not isinstance(left, bool)
            and isinstance(right, (int, float))
            and not isinstance(right, bool)
        )
        if not comparable:
            return False
        if op == "lt":
            return left < right  # type: ignore[operator]
        if op == "lte":
            return left <= right  # type: ignore[operator]
        if op == "gt":
            return left > right  # type: ignore[operator]
        return left >= right  # type: ignore[operator]
    if op == "contains":
        return isinstance(left, (str, list, dict)) and right in left  # type: ignore[operator]
    if op == "starts_with":
        return isinstance(left, str) and isinstance(right, str) and left.startswith(right)
    if op == "ends_with":
        return isinstance(left, str) and isinstance(right, str) and left.endswith(right)
    if op == "in":
        return isinstance(right, (str, list, dict)) and left in right  # type: ignore[operator]
    return False


def choose_route(node: FlowNode, state: FlowState) -> str:
    config = node.config
    try:
        if node.type == "if_else":
            return "true" if evaluate_condition(config["condition"], state) else "false"
        if node.type == "loop":
            decisions = state["variables"].get("_loopDecisions")
            if isinstance(decisions, dict):
                route = decisions.get(node.id)
                if route in {"body", "done"}:
                    return str(route)
            return "done"
        value = resolve_operand(config["value"], state)
        for case in config["cases"]:
            if _json_equal(value, case["equals"]):
                return case["route"]
        return "default"
    except (KeyError, TypeError, ValueError) as exc:
        raise _fail(node.id, f"invalid structured branching config: {exc}") from exc


async def execute_set_variable(
    *, node: FlowNode, state: FlowState, ctx: object
) -> dict[str, Any]:
    del ctx
    try:
        value = resolve_operand(node.config["value"], state)
        if value is _MISSING:
            raise ValueError("value reference does not exist")
        variables = deepcopy(state["variables"])
        segments = node.config["name"].split(".")
        cursor: dict[str, JSONValue] = variables
        for segment in segments[:-1]:
            child = cursor.get(segment)
            if child is None:
                child = {}
                cursor[segment] = child
            if not isinstance(child, dict):
                raise ValueError(f"variable path {segment!r} is not an object")
            cursor = child
        cursor[segments[-1]] = deepcopy(value)  # type: ignore[assignment]
        return {"variables": variables}
    except (KeyError, TypeError, ValueError) as exc:
        raise _fail(node.id, f"invalid set_variable config: {exc}") from exc


async def execute_branch(*, node: FlowNode, state: FlowState, ctx: object) -> dict[str, Any]:
    del node, state, ctx
    return {}
