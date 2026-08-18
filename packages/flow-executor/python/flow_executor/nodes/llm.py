"""flow_executor.nodes.llm — the `llm` node executor (design.md §4a-A).

`config.systemPrompt` (optional, real schema field) becomes a leading
`system` message; `current_text` becomes the single `user` message. No
`messages`/conversation-history field exists on `LlmProviderConfig` by
design — see design.md §4a-A's rejected-alternatives table for why that is
a category error (design-time config vs. per-execution runtime data), not
an oversight.

`systemPrompt` MAY contain safe `{{input}}`/`{{text}}`/`{{variables.name}}`
(or legacy top-level `{{name}}`) placeholders — resolved via the same
`templating` module `http_tool` uses (llm-provider.schema.json's
`systemPrompt` description). Templating is TEXT-ONLY substitution, never
code evaluation, and referenced content is never granted instruction
authority: it is inserted as literal text into the `system` message, not
re-parsed as an instruction.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from flow_schema import FlowNode
from provider_contracts import LlmProviderConfig

from ..adapters import ChatMessage
from ..config import coerce_config
from ..errors import ProviderNotFoundError
from ..state import FlowState
from ..templating import build_template_scope, resolve_template

if TYPE_CHECKING:
    from ..compiler import ExecutionContext


async def execute_llm(*, node: FlowNode, state: FlowState, ctx: ExecutionContext) -> dict[str, Any]:
    config = coerce_config(node, ctx, LlmProviderConfig)
    adapter = ctx.adapters.resolve_llm(config.provider)
    if adapter is None:
        raise ProviderNotFoundError(
            f"node {node.id!r}: no LLM adapter registered for provider {config.provider!r}"
        )

    # REAL FIELD READ — no adapter-level convention, no hardcoded envelope.
    # `systemPrompt` is optional, so "no system message" stays a first-class
    # valid shape: the messages list is [user] when unset, [system, user]
    # when set.
    messages: list[ChatMessage] = []
    if config.systemPrompt:
        scope = build_template_scope(
            input_text=state["input_text"],
            current_text=state["current_text"],
            variables=state["variables"],
        )
        system_prompt = resolve_template(config.systemPrompt, scope, where="systemPrompt")
        messages.append({"role": "system", "content": system_prompt})
    messages.append({"role": "user", "content": state["current_text"]})

    return {"current_text": await adapter.complete(messages, config)}
