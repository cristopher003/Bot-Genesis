"""Tests for channel_response + attachments seeding."""

from __future__ import annotations

import pytest
from flow_executor.executor import aexecute
from flow_executor.nodes.channel_response import execute_channel_response
from flow_schema import FlowIr, FlowNode


@pytest.mark.asyncio
async def test_channel_response_sets_messages_and_text_fallback() -> None:
    node = FlowNode(
        id="cr",
        type="channel_response",
        config={
            "messages": [
                {
                    "kind": "interactive",
                    "interactiveType": "button",
                    "body": "Elige",
                    "action": {"buttons": [{"id": "a", "title": "A"}]},
                }
            ]
        },
        inputs=["text"],
        outputs=["text"],
    )
    update = await execute_channel_response(
        node=node,
        state={
            "input_text": "x",
            "input_audio": None,
            "variables": {},
            "session_id": "s",
            "current_text": "x",
            "audio": None,
            "outbound_messages": [],
            "node_traces": {},
            "failures": [],
        },
        ctx=None,
    )
    assert update["current_text"] == "Elige"
    assert update["outbound_messages"][0]["kind"] == "interactive"


@pytest.mark.asyncio
async def test_channel_response_templates_body() -> None:
    node = FlowNode(
        id="cr",
        type="channel_response",
        config={
            "messages": [
                {
                    "kind": "interactive",
                    "interactiveType": "button",
                    "body": "Hola {{variables.name}}",
                    "action": {"buttons": [{"id": "a", "title": "A"}]},
                }
            ]
        },
        inputs=["text"],
        outputs=["text"],
    )
    update = await execute_channel_response(
        node=node,
        state={
            "input_text": "x",
            "input_audio": None,
            "variables": {"name": "Ana"},
            "session_id": "s",
            "current_text": "x",
            "audio": None,
            "outbound_messages": [],
            "node_traces": {},
            "failures": [],
        },
        ctx=None,
    )
    assert update["current_text"] == "Hola Ana"
    assert update["outbound_messages"][0]["body"] == "Hola Ana"


@pytest.mark.asyncio
async def test_execute_exposes_messages_and_attachments() -> None:
    flow = FlowIr.model_validate(
        {
            "schemaVersion": "2026-01",
            "flowId": "rich",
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
                    "id": "cr",
                    "type": "channel_response",
                    "config": {
                        "messages": [
                            {"kind": "text", "body": "hola"},
                            {
                                "kind": "media",
                                "mediaType": "image",
                                "url": "https://example.com/a.png",
                                "caption": "img",
                            },
                        ]
                    },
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
                {"from": {"node": "input", "port": "text"}, "to": {"node": "cr", "port": "text"}},
                {"from": {"node": "cr", "port": "text"}, "to": {"node": "output", "port": "response"}},
            ],
        }
    )
    result = await aexecute(
        flow,
        input_text="hi",
        input_attachments=[{"id": "att-1", "mimeType": "application/pdf", "filename": "c.pdf"}],
    )
    assert result.status == "success", result.error
    assert result.output["text"] == "hola"
    assert len(result.output["messages"]) == 2
    assert result.variables["_attachments"][0]["id"] == "att-1"
