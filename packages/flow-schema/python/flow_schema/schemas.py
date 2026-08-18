"""Loads the canonical ``schemas/*.json`` documents as package data.

Two resolution modes are supported, tried in order:

1. **Workspace / editable mode** (the normal dev + uv-workspace path):
   ``schemas/`` lives two directories up from this file
   (``packages/flow-schema/schemas``, a sibling of ``python/``) — this is how
   ``apps/runtime-api`` and ``apps/standalone-runtime`` consume this package
   via a uv workspace path dependency (editable install).
2. **Packaged wheel fallback**: if the canonical directory isn't present
   (e.g. this package was installed from a real, non-editable wheel built
   outside the monorepo), fall back to the copy that hatchling
   force-includes at ``flow_schema/schemas/`` inside the wheel itself — see
   ``[tool.hatch.build.targets.wheel.force-include]`` in ``pyproject.toml``.

Both modes read the exact same JSON bytes — there is only ever one canonical
source of truth per install.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

_THIS_DIR = Path(__file__).resolve().parent  # .../python/flow_schema
_WORKSPACE_SCHEMAS_DIR = _THIS_DIR.parents[1] / "schemas"  # .../packages/flow-schema/schemas
_BUNDLED_SCHEMAS_DIR = _THIS_DIR / "schemas"  # force-included wheel copy

_SCHEMA_FILENAMES = {
    "canvas": "canvas.schema.json",
    "flow_ir": "flow.ir.schema.json",
    "manifest": "manifest.schema.json",
    "variables": "variables.schema.json",
}


def _schemas_dir() -> Path:
    if _WORKSPACE_SCHEMAS_DIR.is_dir():
        return _WORKSPACE_SCHEMAS_DIR
    if _BUNDLED_SCHEMAS_DIR.is_dir():
        return _BUNDLED_SCHEMAS_DIR
    raise FileNotFoundError(
        "flow_schema: could not locate schemas/*.json in either the workspace "
        f"location ({_WORKSPACE_SCHEMAS_DIR}) or the bundled wheel location "
        f"({_BUNDLED_SCHEMAS_DIR}). Reinstall the package or run from within "
        "the bot-genesis monorepo."
    )


def _load_schema(filename: str) -> dict[str, Any]:
    path = _schemas_dir() / filename
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def load_canvas_schema() -> dict[str, Any]:
    return _load_schema(_SCHEMA_FILENAMES["canvas"])


def load_flow_ir_schema() -> dict[str, Any]:
    return _load_schema(_SCHEMA_FILENAMES["flow_ir"])


def load_manifest_schema() -> dict[str, Any]:
    return _load_schema(_SCHEMA_FILENAMES["manifest"])


def load_variables_schema() -> dict[str, Any]:
    return _load_schema(_SCHEMA_FILENAMES["variables"])


# Wire-format contract version (calendar-tagged). Orthogonal to this
# package's own version — mirrors the TS side's SCHEMA_VERSION export.
SCHEMA_VERSION = "2026-01"
