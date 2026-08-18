"""flow_executor.nodes.stt — the `stt` node executor (design.md §4 table).

Errors (non-retryable) if `state["input_audio"] is None` — which is ALWAYS
the case via `/run` today, by design (proposal's Out of Scope: no audio
field on `RunRequest`). This node is real and unit-testable via
`execute(..., input_audio=b"...")` directly (specs/flow-execution "STT/TTS
nodes are unit-testable without audio transport"), just not reachable
end-to-end over HTTP in this change.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from flow_schema import FlowNode
from provider_contracts import SttProviderConfig

from ..config import coerce_config
from ..errors import ConfigValidationError, ProviderNotFoundError
from ..state import FlowState

if TYPE_CHECKING:
    from ..compiler import ExecutionContext


async def execute_stt(*, node: FlowNode, state: FlowState, ctx: ExecutionContext) -> dict[str, Any]:
    if state["input_audio"] is None:
        # Non-retryable: the same (missing) audio is present on every
        # attempt, so retrying cannot change the outcome.
        raise ConfigValidationError(
            f"node {node.id!r}: stt requires input_audio, none was provided "
            "(no audio field exists on RunRequest in this change — see "
            "proposal.md's Out of Scope)"
        )

    config = coerce_config(node, ctx, SttProviderConfig)
    adapter = ctx.adapters.stt.get(config.provider)
    if adapter is None:
        raise ProviderNotFoundError(
            f"node {node.id!r}: no STT adapter registered for provider {config.provider!r}"
        )

    return {"current_text": await adapter.transcribe(state["input_audio"], config)}
