"""flow_executor.nodes.text_response — fixed/templated reply into current_text.

No LLM provider: resolves ``config.template`` with the shared templating
module (same placeholders as ``http_tool`` / ``llm`` systemPrompt) and
writes the result to ``current_text``. Unresolved placeholders fail closed.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from flow_schema import FlowNode

from ..errors import ConfigValidationError
from ..state import FlowState
from ..templating import build_template_scope, resolve_template

if TYPE_CHECKING:
    from ..compiler import ExecutionContext


async def execute_text_response(
    *, node: FlowNode, state: FlowState, ctx: ExecutionContext
) -> dict[str, Any]:
    del ctx
    config = node.config if isinstance(node.config, dict) else {}
    template = config.get("template")
    if not isinstance(template, str) or not template:
        raise ConfigValidationError(
            f"node {node.id!r}: text_response.config.template must be a non-empty string"
        )

    scope = build_template_scope(
        input_text=state["input_text"],
        current_text=state["current_text"],
        variables=state["variables"],
    )
    text = resolve_template(template, scope, where=f"node:{node.id}.template")
    return {"current_text": text}
