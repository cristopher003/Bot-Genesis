"""flow_executor.nodes — the real home of the `NodeExecutor` Protocol and
the `NODE_EXECUTORS` dispatch table (design.md §4).

**Re-homing note (Batch 3, Phase 5)**: Batch 2 (Phase 3) defined a
placeholder `NodeExecutor` Protocol and an empty `NODE_EXECUTORS: dict = {}`
directly inside `compiler.py`, with an explicit hand-off note that Phase 5
would move both here. That move happens in this module: `compiler.py` now
does `from .nodes import NODE_EXECUTORS, NodeExecutor` instead of defining
either locally. `NODE_EXECUTORS` remains the exact same dict OBJECT
throughout the process — `compiler.NODE_EXECUTORS` and `nodes.NODE_EXECUTORS`
are two names bound to one dict — so the existing test suites
(`test_compiler.py`, `test_policies.py`) that do
`compiler.NODE_EXECUTORS["fake"] = fake_fn` continue to work completely
unmodified: mutating the dict through either name mutates the one shared
object.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any, Protocol

from flow_schema import FlowNode

from ..state import FlowState
from .chat_input import execute_chat_input
from .chat_output import execute_chat_output
from .http_tool import execute_http_tool
from .llm import execute_llm
from .stt import execute_stt
from .state_branching import execute_branch, execute_set_variable
from .delay_merge import execute_delay, execute_fork, execute_merge
from .channel_response import execute_channel_response
from .loops_subflows import execute_loop, execute_subflow
from .text_response import execute_text_response
from .await_external import execute_await_external
from .tts import execute_tts
from .rag_retrieve import execute_rag_retrieve

if TYPE_CHECKING:
    from ..compiler import ExecutionContext

__all__ = [
    "NODE_EXECUTORS",
    "NodeExecutor",
    "execute_chat_input",
    "execute_chat_output",
    "execute_http_tool",
    "execute_llm",
    "execute_stt",
    "execute_branch",
    "execute_set_variable",
    "execute_text_response",
    "execute_await_external",
    "execute_rag_retrieve",
    "execute_delay",
    "execute_fork",
    "execute_merge",
    "execute_loop",
    "execute_subflow",
    "execute_channel_response",
    "execute_tts",
]


class NodeExecutor(Protocol):
    """Uniform signature every node executor implements (design.md §4).

    One shape for all 6 kinds is what makes `NODE_EXECUTORS` a trivially
    typed dispatch table rather than a switch statement per node kind.
    """

    async def __call__(
        self, *, node: FlowNode, state: FlowState, ctx: ExecutionContext
    ) -> dict[str, Any]: ...


#: FlowNode.type -> NodeExecutor. All 6 base kinds from
#: @bot-genesis/node-definitions are real here — no placeholders remain.
NODE_EXECUTORS: dict[str, NodeExecutor] = {
    "chat_input": execute_chat_input,
    "llm": execute_llm,
    "http_tool": execute_http_tool,
    "stt": execute_stt,
    "tts": execute_tts,
    "chat_output": execute_chat_output,
    "text_response": execute_text_response,
    "await_external": execute_await_external,
    "rag_retrieve": execute_rag_retrieve,
    "channel_response": execute_channel_response,
    "delay": execute_delay,
    "fork": execute_fork,
    "merge": execute_merge,
    "loop": execute_loop,
    "subflow": execute_subflow,
    "set_variable": execute_set_variable,
    "if_else": execute_branch,
    "switch": execute_branch,
}
