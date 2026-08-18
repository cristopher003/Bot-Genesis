"""Tests for await_external node and waiting wire helpers."""

from __future__ import annotations

import pytest
from flow_executor.errors import ConfigValidationError
from flow_executor.executor import aexecute
from flow_executor.nodes.await_external import execute_await_external
from flow_executor.sessions import (
    await_external_payload,
    resolve_wire_status,
    should_await_external,
)
from flow_schema import FlowIr, FlowNode


def _state(*, variables: dict | None = None) -> dict:
    return {
        "input_text": "necesito ayuda",
        "input_audio": None,
        "variables": variables or {"ticket": "T-1"},
        "session_id": "sess-1",
        "current_text": "",
        "audio": None,
        "node_traces": {},
        "failures": [],
        "outbound_messages": [],
    }


@pytest.mark.asyncio
async def test_await_external_sets_flags_and_message() -> None:
    node = FlowNode(
        id="await-1",
        type="await_external",
        config={
            "reason": "human_review:{{variables.ticket}}",
            "message": "Un agente tomará el ticket {{variables.ticket}}.",
        },
        inputs=["in"],
        outputs=["out"],
    )
    update = await execute_await_external(node=node, state=_state(), ctx=None)
    assert update["variables"]["_awaitExternal"] is True
    assert update["variables"]["_awaitReason"] == "human_review:T-1"
    assert update["variables"]["_awaitNodeId"] == "await-1"
    assert isinstance(update["variables"]["_awaitToken"], str)
    assert len(update["variables"]["_awaitToken"]) > 8
    assert update["current_text"] == "Un agente tomará el ticket T-1."
    assert should_await_external(update["variables"]) is True
    assert resolve_wire_status("success", update["variables"]) == "waiting"
    payload = await_external_payload(update["variables"])
    assert payload is not None
    assert payload["reason"] == "human_review:T-1"
    assert payload["nodeId"] == "await-1"


@pytest.mark.asyncio
async def test_await_external_requires_reason() -> None:
    node = FlowNode(
        id="await-1",
        type="await_external",
        config={},
        inputs=["in"],
        outputs=["out"],
    )
    with pytest.raises(ConfigValidationError):
        await execute_await_external(node=node, state=_state(), ctx=None)


@pytest.mark.asyncio
async def test_flow_with_await_external_ends_successfully() -> None:
    flow = FlowIr.model_validate(
        {
            "schemaVersion": "2026-01",
            "flowId": "await-demo",
            "version": "0.0.1",
            "nodes": [
                {"id": "in", "type": "chat_input", "config": {}, "inputs": [], "outputs": ["text"]},
                {
                    "id": "await",
                    "type": "await_external",
                    "config": {"reason": "ops", "message": "Espera…"},
                    "inputs": ["in"],
                    "outputs": ["out"],
                },
                {"id": "out", "type": "chat_output", "config": {}, "inputs": ["response"], "outputs": []},
            ],
            "edges": [
                {"from": {"node": "in", "port": "text"}, "to": {"node": "await", "port": "in"}},
                {"from": {"node": "await", "port": "out"}, "to": {"node": "out", "port": "response"}},
            ],
        }
    )
    result = await aexecute(flow, input_text="hola")
    assert result.status == "success"
    assert result.variables["_awaitExternal"] is True
    assert (result.output or {}).get("text") == "Espera…"
    assert resolve_wire_status(result.status, result.variables) == "waiting"


def test_wire_helpers_ignore_string_true() -> None:
    assert should_await_external({"_awaitExternal": "true"}) is False
    assert resolve_wire_status("success", {"_awaitExternal": False}) == "success"
    assert resolve_wire_status("error", {"_awaitExternal": True}) == "error"
