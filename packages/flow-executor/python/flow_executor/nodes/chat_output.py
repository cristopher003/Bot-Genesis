"""flow_executor.nodes.chat_output — terminal identity passthrough
(design.md §4 table).

No provider, no config contract, no transformation: `chat_output` does not
change `current_text`. Its value is in being a real, dispatched node — its
trace entry (recorded by `compiler._make_node_fn`'s policy wrapper) is what
makes the final `ExecutionResult.output.text` attributable to a genuine
terminal node rather than an assumption about the last node in the list.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from flow_schema import FlowNode

from ..state import FlowState

if TYPE_CHECKING:
    from ..compiler import ExecutionContext


async def execute_chat_output(
    *, node: FlowNode, state: FlowState, ctx: ExecutionContext
) -> dict[str, Any]:
    del node, ctx
    return {"current_text": state["current_text"]}
