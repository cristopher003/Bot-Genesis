"""Load signed node plugins into the standalone runtime before bundle ops."""

from __future__ import annotations

import os
from collections.abc import Mapping
from typing import Any

from flow_executor import PluginLoadError, load_plugins_from_env

from .loader import register_node_ports

_loaded = False
_registered: list[dict[str, Any]] = []


def ensure_plugins_loaded(environ: Mapping[str, str] | None = None) -> list[dict[str, Any]]:
    """Idempotent: load plugins from env once per process."""
    global _loaded, _registered
    if _loaded:
        return list(_registered)
    env = environ if environ is not None else os.environ
    try:
        registered = load_plugins_from_env(env)
    except PluginLoadError:
        raise
    for item in registered:
        register_node_ports(item["type"], item["inputs"], item["outputs"])
    _registered = list(registered)
    _loaded = True
    return list(_registered)


def reset_plugins_for_tests() -> None:
    """Test helper — allows reloading plugins in the same process."""
    global _loaded, _registered
    _loaded = False
    _registered = []
