"""Loads the canonical ``schemas/*.json`` documents as package data.

shared-types only ships the cross-boundary contracts here (run-request,
run-result) — TS-only helpers like pagination have no Python equivalent, see
../../src/pagination.ts. Mirrors packages/flow-schema/python/flow_schema/
schemas.py exactly otherwise.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

_THIS_DIR = Path(__file__).resolve().parent  # .../python/shared_types
_WORKSPACE_SCHEMAS_DIR = _THIS_DIR.parents[1] / "schemas"  # .../packages/shared-types/schemas
_BUNDLED_SCHEMAS_DIR = _THIS_DIR / "schemas"  # force-included wheel copy

_SCHEMA_FILENAMES = {
    "run_request": "run-request.schema.json",
    "run_result": "run-result.schema.json",
}


def _schemas_dir() -> Path:
    if _WORKSPACE_SCHEMAS_DIR.is_dir():
        return _WORKSPACE_SCHEMAS_DIR
    if _BUNDLED_SCHEMAS_DIR.is_dir():
        return _BUNDLED_SCHEMAS_DIR
    raise FileNotFoundError(
        "shared_types: could not locate schemas/*.json in either the "
        f"workspace location ({_WORKSPACE_SCHEMAS_DIR}) or the bundled wheel "
        f"location ({_BUNDLED_SCHEMAS_DIR}). Reinstall the package or run "
        "from within the bot-genesis monorepo."
    )


def _load_schema(filename: str) -> dict[str, Any]:
    path = _schemas_dir() / filename
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def load_run_request_schema() -> dict[str, Any]:
    return _load_schema(_SCHEMA_FILENAMES["run_request"])


def load_run_result_schema() -> dict[str, Any]:
    return _load_schema(_SCHEMA_FILENAMES["run_result"])


# Wire-format contract version (calendar-tagged). Mirrors the TS side's
# SCHEMA_VERSION export.
SCHEMA_VERSION = "2026-01"
