"""flow_executor.nodes.await_external — mark session waiting for external resume.

Ends the turn (graph continues to chat_output). Sets reserved variables so
runtimes can map ExecutionResult success → RunResult status ``waiting``.
"""

from __future__ import annotations

import uuid
from copy import deepcopy
from typing import TYPE_CHECKING, Any

from flow_schema import FlowNode

from ..errors import ConfigValidationError
from ..sessions import (
    AWAIT_EXTERNAL_KEY,
    AWAIT_NODE_ID_KEY,
    AWAIT_REASON_KEY,
    AWAIT_TOKEN_KEY,
)
from ..state import FlowState
from ..templating import build_template_scope, resolve_template

if TYPE_CHECKING:
    from ..compiler import ExecutionContext


async def execute_await_external(
    *, node: FlowNode, state: FlowState, ctx: ExecutionContext
) -> dict[str, Any]:
    del ctx
    config = node.config if isinstance(node.config, dict) else {}
    reason_template = config.get("reason")
    if not isinstance(reason_template, str) or not reason_template:
        raise ConfigValidationError(
            f"node {node.id!r}: await_external.config.reason must be a non-empty string"
        )

    scope = build_template_scope(
        input_text=state["input_text"],
        current_text=state["current_text"],
        variables=state["variables"],
    )
    reason = resolve_template(reason_template, scope, where=f"node:{node.id}.reason")
    token = str(uuid.uuid4())

    variables = deepcopy(dict(state["variables"]))
    variables[AWAIT_EXTERNAL_KEY] = True
    variables[AWAIT_REASON_KEY] = reason
    variables[AWAIT_TOKEN_KEY] = token
    variables[AWAIT_NODE_ID_KEY] = node.id

    update: dict[str, Any] = {"variables": variables}

    message_template = config.get("message")
    if message_template is not None:
        if not isinstance(message_template, str) or not message_template:
            raise ConfigValidationError(
                f"node {node.id!r}: await_external.config.message must be a non-empty string when set"
            )
        update["current_text"] = resolve_template(
            message_template, scope, where=f"node:{node.id}.message"
        )

    return update
