"""flow_executor.nodes.delay_merge — delay / fork / merge executors.

Routing for fork/merge is owned by ``compiler.py`` (LangGraph fan-out and
multi-source barrier). These executors only perform local work.
"""

from __future__ import annotations

import asyncio
from typing import TYPE_CHECKING, Any

from flow_schema import FlowNode

from ..errors import ConfigValidationError
from ..state import FlowState

if TYPE_CHECKING:
    from ..compiler import ExecutionContext

_MAX_DELAY_MS = 300_000


async def execute_delay(
    *, node: FlowNode, state: FlowState, ctx: ExecutionContext
) -> dict[str, Any]:
    del state, ctx
    config = node.config if isinstance(node.config, dict) else {}
    duration = config.get("durationMs")
    if not isinstance(duration, int) or isinstance(duration, bool) or duration < 0:
        raise ConfigValidationError(
            f"node {node.id!r}: delay.config.durationMs must be an integer >= 0"
        )
    if duration > _MAX_DELAY_MS:
        raise ConfigValidationError(
            f"node {node.id!r}: delay.config.durationMs must be <= {_MAX_DELAY_MS}"
        )
    if duration:
        await asyncio.sleep(duration / 1000.0)
    return {}


async def execute_fork(
    *, node: FlowNode, state: FlowState, ctx: ExecutionContext
) -> dict[str, Any]:
    del node, state, ctx
    return {}


async def execute_merge(
    *, node: FlowNode, state: FlowState, ctx: ExecutionContext
) -> dict[str, Any]:
    del node, state, ctx
    return {}
