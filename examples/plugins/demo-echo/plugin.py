"""Demo echo plugin — NOT part of Bot Genesis core (verticals stay out).

Prefixes current_text / input with `[echo] `. Used only as an example for
signed node plugins (openspec/changes/node-plugins).
"""

from __future__ import annotations

from typing import Any


async def execute(*, node: Any, state: dict[str, Any], ctx: Any) -> dict[str, Any]:
    del node, ctx
    text = state.get("current_text") or state.get("input_text") or ""
    return {"current_text": f"[echo] {text}"}
