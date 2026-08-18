"""Loads the canonical ``schemas/*.json`` documents as package data.

Mirrors packages/flow-schema/python/flow_schema/schemas.py exactly — see
that file for the full rationale of the two-mode (workspace / bundled-wheel)
resolution strategy.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

_THIS_DIR = Path(__file__).resolve().parent  # .../python/provider_contracts
_WORKSPACE_SCHEMAS_DIR = _THIS_DIR.parents[1] / "schemas"  # .../packages/provider-contracts/schemas
_BUNDLED_SCHEMAS_DIR = _THIS_DIR / "schemas"  # force-included wheel copy

_SCHEMA_FILENAMES = {
    "llm": "llm-provider.schema.json",
    "stt": "stt-provider.schema.json",
    "tts": "tts-provider.schema.json",
    "http_tool": "http-tool-provider.schema.json",
}


def _schemas_dir() -> Path:
    if _WORKSPACE_SCHEMAS_DIR.is_dir():
        return _WORKSPACE_SCHEMAS_DIR
    if _BUNDLED_SCHEMAS_DIR.is_dir():
        return _BUNDLED_SCHEMAS_DIR
    raise FileNotFoundError(
        "provider_contracts: could not locate schemas/*.json in either the "
        f"workspace location ({_WORKSPACE_SCHEMAS_DIR}) or the bundled wheel "
        f"location ({_BUNDLED_SCHEMAS_DIR}). Reinstall the package or run "
        "from within the bot-genesis monorepo."
    )


def _load_schema(filename: str) -> dict[str, Any]:
    path = _schemas_dir() / filename
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def load_llm_provider_schema() -> dict[str, Any]:
    return _load_schema(_SCHEMA_FILENAMES["llm"])


def load_stt_provider_schema() -> dict[str, Any]:
    return _load_schema(_SCHEMA_FILENAMES["stt"])


def load_tts_provider_schema() -> dict[str, Any]:
    return _load_schema(_SCHEMA_FILENAMES["tts"])


def load_http_tool_provider_schema() -> dict[str, Any]:
    return _load_schema(_SCHEMA_FILENAMES["http_tool"])


# Wire-format contract version (calendar-tagged). Mirrors the TS side's
# SCHEMA_VERSION export.
SCHEMA_VERSION = "2026-01"
