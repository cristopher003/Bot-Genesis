"""flow_executor.nodes.tts — the `tts` node executor (design.md §4 table,
§4a-B).

`config.model` is a REQUIRED real schema field (§4a-B) — no adapter-level
default model constant exists. `current_text` is deliberately left
untouched (the returned dict has no `current_text` key) so a `tts` node
placed mid-flow does not erase the running conversational text a later
node might still need.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from flow_schema import FlowNode
from provider_contracts import TtsProviderConfig

from ..config import coerce_config
from ..errors import ProviderNotFoundError
from ..state import FlowState

if TYPE_CHECKING:
    from ..compiler import ExecutionContext


async def execute_tts(*, node: FlowNode, state: FlowState, ctx: ExecutionContext) -> dict[str, Any]:
    config = coerce_config(node, ctx, TtsProviderConfig)
    adapter = ctx.adapters.tts.get(config.provider)
    if adapter is None:
        raise ProviderNotFoundError(
            f"node {node.id!r}: no TTS adapter registered for provider {config.provider!r}"
        )

    audio = await adapter.synthesize(state["current_text"], config)
    return {"audio": audio}
