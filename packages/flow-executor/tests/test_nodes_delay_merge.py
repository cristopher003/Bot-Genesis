"""tests for delay / fork / merge control nodes."""

from __future__ import annotations

import time

import pytest
from flow_executor.errors import ConfigValidationError
from flow_executor.executor import aexecute
from flow_executor.nodes.delay_merge import execute_delay
from flow_schema import FlowIr, FlowNode


def _state() -> dict:
    return {
        "input_text": "hola",
        "input_audio": None,
        "variables": {},
        "session_id": "sess-1",
        "current_text": "hola",
        "audio": None,
        "node_traces": {},
        "failures": [],
    }


@pytest.mark.asyncio
async def test_delay_sleeps_at_least_duration() -> None:
    node = FlowNode(
        id="d1",
        type="delay",
        config={"durationMs": 40},
        inputs=["in"],
        outputs=["out"],
    )
    started = time.perf_counter()
    update = await execute_delay(node=node, state=_state(), ctx=None)
    elapsed_ms = (time.perf_counter() - started) * 1000
    assert update == {}
    assert elapsed_ms >= 35


@pytest.mark.asyncio
async def test_delay_rejects_negative() -> None:
    node = FlowNode(
        id="d1",
        type="delay",
        config={"durationMs": -1},
        inputs=["in"],
        outputs=["out"],
    )
    with pytest.raises(ConfigValidationError):
        await execute_delay(node=node, state=_state(), ctx=None)


@pytest.mark.asyncio
async def test_fork_two_delays_merge_barrier() -> None:
    flow = FlowIr.model_validate(
        {
            "schemaVersion": "2026-02",
            "flowId": "fork-merge",
            "version": "0.1.0",
            "nodes": [
                {
                    "id": "input",
                    "type": "chat_input",
                    "config": {},
                    "inputs": [],
                    "outputs": ["text"],
                },
                {
                    "id": "fork",
                    "type": "fork",
                    "config": {"branches": ["a", "b"]},
                    "inputs": ["in"],
                    "outputs": ["a", "b"],
                },
                {
                    "id": "da",
                    "type": "delay",
                    "config": {"durationMs": 30},
                    "inputs": ["in"],
                    "outputs": ["out"],
                },
                {
                    "id": "db",
                    "type": "delay",
                    "config": {"durationMs": 30},
                    "inputs": ["in"],
                    "outputs": ["out"],
                },
                {
                    "id": "merge",
                    "type": "merge",
                    "config": {"expectedInputs": ["a", "b"], "mode": "all"},
                    "inputs": ["a", "b"],
                    "outputs": ["out"],
                },
                {
                    "id": "say",
                    "type": "text_response",
                    "config": {"template": "listo"},
                    "inputs": ["text"],
                    "outputs": ["text"],
                },
                {
                    "id": "output",
                    "type": "chat_output",
                    "config": {},
                    "inputs": ["response"],
                    "outputs": [],
                },
            ],
            "edges": [
                {"from": {"node": "input", "port": "text"}, "to": {"node": "fork", "port": "in"}},
                {"from": {"node": "fork", "port": "a"}, "to": {"node": "da", "port": "in"}},
                {"from": {"node": "fork", "port": "b"}, "to": {"node": "db", "port": "in"}},
                {"from": {"node": "da", "port": "out"}, "to": {"node": "merge", "port": "a"}},
                {"from": {"node": "db", "port": "out"}, "to": {"node": "merge", "port": "b"}},
                {"from": {"node": "merge", "port": "out"}, "to": {"node": "say", "port": "text"}},
                {"from": {"node": "say", "port": "text"}, "to": {"node": "output", "port": "response"}},
            ],
        }
    )
    started = time.perf_counter()
    result = await aexecute(flow, input_text="x")
    elapsed_ms = (time.perf_counter() - started) * 1000
    assert result.status == "success", result.error
    assert result.output == {"text": "listo"}
    # Parallel delays (~30ms each) should finish near max, not sum.
    assert elapsed_ms < 120
