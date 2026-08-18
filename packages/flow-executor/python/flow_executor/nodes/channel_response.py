"""flow_executor.nodes.channel_response — structured outbound channel messages."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from flow_schema import FlowNode

from ..errors import ConfigValidationError
from ..state import FlowState
from ..templating import build_template_scope, resolve_json_template

if TYPE_CHECKING:
    from ..compiler import ExecutionContext

_VALID_KINDS = frozenset({"text", "interactive", "media"})


def _fallback_text(messages: list[dict[str, Any]]) -> str:
    for message in messages:
        body = message.get("body")
        if isinstance(body, str) and body:
            return body
        caption = message.get("caption")
        if isinstance(caption, str) and caption:
            return caption
    return ""


async def execute_channel_response(
    *, node: FlowNode, state: FlowState, ctx: ExecutionContext
) -> dict[str, Any]:
    del ctx
    config = node.config if isinstance(node.config, dict) else {}
    messages = config.get("messages")
    if not isinstance(messages, list) or not messages:
        raise ConfigValidationError(
            f"node {node.id!r}: channel_response.config.messages must be a non-empty array"
        )
    scope = build_template_scope(
        input_text=state["input_text"],
        current_text=state["current_text"],
        variables=state["variables"],
    )
    normalized: list[dict[str, Any]] = []
    for index, item in enumerate(messages):
        if not isinstance(item, dict):
            raise ConfigValidationError(
                f"node {node.id!r}: messages[{index}] must be an object"
            )
        kind = item.get("kind")
        if kind not in _VALID_KINDS:
            raise ConfigValidationError(
                f"node {node.id!r}: messages[{index}].kind must be text|interactive|media"
            )
        resolved = resolve_json_template(
            dict(item), scope, path=f"node:{node.id}.messages[{index}]"
        )
        if not isinstance(resolved, dict):
            raise ConfigValidationError(
                f"node {node.id!r}: messages[{index}] must resolve to an object"
            )
        normalized.append(resolved)
    return {
        "outbound_messages": normalized,
        "current_text": _fallback_text(normalized),
    }
