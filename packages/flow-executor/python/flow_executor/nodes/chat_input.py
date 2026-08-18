"""flow_executor.nodes.chat_input — seeds `current_text` from the
execution's `input_text` (design.md §4 table).

No provider, no config contract: `chat_input` is a pure state seed, not an
adapter call. `@bot-genesis/node-definitions`' `BASE_NODE_DEFINITIONS` entry
for `chat_input` has no `configContract`, confirming this on the TS side too.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from flow_schema import FlowNode

from ..state import FlowState

if TYPE_CHECKING:
    from ..compiler import ExecutionContext


async def execute_chat_input(
    *, node: FlowNode, state: FlowState, ctx: ExecutionContext
) -> dict[str, Any]:
    """Whatever `aexecute()`/`execute()` was called with as `input_text`
    becomes `current_text` for every downstream node — the single
    convention (design.md §1) that lets any of the 6 node kinds be wired to
    any other without pairwise adapters.
    """
    del node, ctx  # no config, no provider — this node reads only `state`
    return {"current_text": state["input_text"]}
