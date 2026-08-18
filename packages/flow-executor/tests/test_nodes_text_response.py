"""tests/test_nodes_text_response.py — fixed/templated text_response node."""

from __future__ import annotations

import pytest
from flow_executor.errors import ConfigValidationError, UnresolvedVariableError
from flow_executor.nodes.text_response import execute_text_response
from flow_schema import FlowNode


def _state(*, variables: dict | None = None, current_text: str = "hola") -> dict:
    return {
        "input_text": "hola",
        "input_audio": None,
        "variables": variables or {},
        "session_id": "sess-1",
        "current_text": current_text,
        "audio": None,
        "node_traces": {},
        "failures": [],
    }


def _node(template: object) -> FlowNode:
    return FlowNode(
        id="say",
        type="text_response",
        config={"template": template} if template is not None else {},
        inputs=["text"],
        outputs=["text"],
    )


@pytest.mark.asyncio
async def test_literal_template() -> None:
    update = await execute_text_response(node=_node("Bienvenido"), state=_state(), ctx=None)
    assert update == {"current_text": "Bienvenido"}


@pytest.mark.asyncio
async def test_placeholders_input_text_and_variables() -> None:
    state = _state(variables={"name": "Ada"}, current_text="prev")
    update = await execute_text_response(
        node=_node("Hola {{variables.name}} (dijo: {{input}}; prev={{text}})"),
        state=state,
        ctx=None,
    )
    assert update == {"current_text": "Hola Ada (dijo: hola; prev=prev)"}


@pytest.mark.asyncio
async def test_unresolved_placeholder_fails_closed() -> None:
    with pytest.raises(UnresolvedVariableError) as exc_info:
        await execute_text_response(
            node=_node("Hola {{variables.missing}}"),
            state=_state(),
            ctx=None,
        )
    assert exc_info.value.retryable is False


@pytest.mark.asyncio
async def test_missing_or_empty_template_raises() -> None:
    with pytest.raises(ConfigValidationError):
        await execute_text_response(node=_node(""), state=_state(), ctx=None)

    node = FlowNode(id="say", type="text_response", config={}, inputs=["text"], outputs=["text"])
    with pytest.raises(ConfigValidationError):
        await execute_text_response(node=node, state=_state(), ctx=None)
