"""tests/test_nodes_chat_output.py — the `chat_output` node executor
(design.md §4 table: terminal identity passthrough)."""

from __future__ import annotations

from flow_executor.adapters import AdapterRegistry
from flow_executor.compiler import ExecutionContext
from flow_executor.nodes import execute_chat_output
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
    return FlowNode(id="n1", type="chat_output", config={}, inputs=["text"])


async def test_chat_output_is_an_identity_passthrough() -> None:
    state = {
        "input_text": "hi",
        "input_audio": None,
        "variables": {},
        "session_id": "sess-1",
        "current_text": "the final answer",
        "audio": None,
        "node_traces": {},
        "failures": [],
    }
    update = await execute_chat_output(node=_node(), state=state, ctx=_ctx())
    assert update == {"current_text": "the final answer"}
