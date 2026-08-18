"""Tests for bounded loop and nested subflow."""

from __future__ import annotations

import pytest
from flow_executor.executor import aexecute
from flow_schema import FlowIr


@pytest.mark.asyncio
async def test_loop_runs_body_max_iterations_then_done() -> None:
    flow = FlowIr.model_validate(
        {
            "schemaVersion": "2026-02",
            "flowId": "loop-demo",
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
                    "id": "loop",
                    "type": "loop",
                    "config": {
                        "maxIterations": 3,
                        "condition": {
                            "op": "is_truthy",
                            "operand": {"kind": "reference", "ref": {"source": "text"}},
                        },
                    },
                    "inputs": ["in"],
                    "outputs": ["body", "done"],
                },
                {
                    "id": "tick",
                    "type": "text_response",
                    "config": {"template": "tick"},
                    "inputs": ["text"],
                    "outputs": ["text"],
                },
                {
                    "id": "say",
                    "type": "text_response",
                    "config": {"template": "done"},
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
                {"from": {"node": "input", "port": "text"}, "to": {"node": "loop", "port": "in"}},
                {"from": {"node": "loop", "port": "body"}, "to": {"node": "tick", "port": "text"}},
                {"from": {"node": "tick", "port": "text"}, "to": {"node": "loop", "port": "in"}},
                {"from": {"node": "loop", "port": "done"}, "to": {"node": "say", "port": "text"}},
                {"from": {"node": "say", "port": "text"}, "to": {"node": "output", "port": "response"}},
            ],
        }
    )
    result = await aexecute(flow, input_text="hola")
    assert result.status == "success", result.error
    assert result.output == {"text": "done"}
    traces = {t["node_id"]: t for t in result.node_traces}
    # chat_input + loop×4 (3 body decisions + 1 done) + tick×3 + say + output
    assert traces["tick"]["status"] == "success"
    assert sum(1 for t in result.node_traces if t["node_id"] == "tick") == 3


@pytest.mark.asyncio
async def test_bare_cycle_rejected_at_compile() -> None:
    flow = FlowIr.model_validate(
        {
            "schemaVersion": "2026-02",
            "flowId": "bad-cycle",
            "version": "0.1.0",
            "nodes": [
                {
                    "id": "a",
                    "type": "text_response",
                    "config": {"template": "a"},
                    "inputs": ["text"],
                    "outputs": ["text"],
                },
                {
                    "id": "b",
                    "type": "text_response",
                    "config": {"template": "b"},
                    "inputs": ["text"],
                    "outputs": ["text"],
                },
            ],
            "edges": [
                {"from": {"node": "a", "port": "text"}, "to": {"node": "b", "port": "text"}},
                {"from": {"node": "b", "port": "text"}, "to": {"node": "a", "port": "text"}},
            ],
        }
    )
    result = await aexecute(flow, input_text="x")
    assert result.status == "error"
    assert "cycle" in (result.error or "").lower()


@pytest.mark.asyncio
async def test_subflow_nested_success() -> None:
    flow = FlowIr.model_validate(
        {
            "schemaVersion": "2026-02",
            "flowId": "parent",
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
                    "id": "sub",
                    "type": "subflow",
                    "config": {
                        "schemaVersion": "2026-01",
                        "maxDepth": 3,
                        "nodes": [
                            {
                                "id": "in",
                                "type": "chat_input",
                                "config": {},
                                "inputs": [],
                                "outputs": ["text"],
                            },
                            {
                                "id": "say",
                                "type": "text_response",
                                "config": {"template": "nested-ok"},
                                "inputs": ["text"],
                                "outputs": ["text"],
                            },
                            {
                                "id": "out",
                                "type": "chat_output",
                                "config": {},
                                "inputs": ["response"],
                                "outputs": [],
                            },
                        ],
                        "edges": [
                            {
                                "from": {"node": "in", "port": "text"},
                                "to": {"node": "say", "port": "text"},
                            },
                            {
                                "from": {"node": "say", "port": "text"},
                                "to": {"node": "out", "port": "response"},
                            },
                        ],
                    },
                    "inputs": ["in"],
                    "outputs": ["out"],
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
                {"from": {"node": "input", "port": "text"}, "to": {"node": "sub", "port": "in"}},
                {"from": {"node": "sub", "port": "out"}, "to": {"node": "output", "port": "response"}},
            ],
        }
    )
    result = await aexecute(flow, input_text="hola")
    assert result.status == "success", result.error
    assert result.output == {"text": "nested-ok"}
