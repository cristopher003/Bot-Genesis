"""tests/test_nodes_chat_input.py — the `chat_input` node executor
(design.md §4 table, specs/flow-execution "Node-Type Dispatch")."""

from __future__ import annotations

from flow_executor.adapters import AdapterRegistry
from flow_executor.compiler import ExecutionContext
from flow_executor.nodes import execute_chat_input
from flow_schema import FlowNode


def _ctx() -> ExecutionContext:
    return ExecutionContext(
        flow_id="f1",
        version="0.1.0",
        schema_version="2026-01",
        session_id="sess-1",
        adapters=AdapterRegistry(),
        timeout_s=30.0,
        max_retries=1,
    )


def _node() -> FlowNode:
    return FlowNode(id="n1", type="chat_input", config={}, outputs=["text"])


async def test_chat_input_seeds_current_text_from_input_text() -> None:
    state = {
        "input_text": "hola mundo",
        "input_audio": None,
        "variables": {},
        "session_id": "sess-1",
        "current_text": "hola mundo",
        "audio": None,
        "node_traces": {},
        "failures": [],
    }
    update = await execute_chat_input(node=_node(), state=state, ctx=_ctx())
    assert update == {"current_text": "hola mundo"}
