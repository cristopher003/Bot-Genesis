"""Channel port extension point.

`server.py` always serves the `api` (`/run`, `/health`) and `webchat` (`/`)
channels directly; those are core routes, not part of this registry.
Everything else a bundle can declare in `manifest.channels` plugs in here
instead of touching `loader.py`'s bundle-validation gate or `server.py`'s
core routes.

`standalone_runtime.whatsapp` (whatsapp-channel change) is the first real
port: importing it (see `server.py`'s side-effect import) calls, at import
time::

    register_channel("whatsapp", mount_whatsapp_routes)

`voice` remains declarable in `manifest.channels` (packages/flow-schema)
but has no registered port yet — `mount_channels()` silently skips it, same
as any other declared-but-unregistered channel name.
"""

from __future__ import annotations

from collections.abc import Callable

from fastapi import FastAPI

from .loader import LoadedBundle

ChannelRegistrar = Callable[[FastAPI, LoadedBundle], None]
"""A channel port registrar: given the app and the loaded bundle, mounts
whatever routes/background tasks that channel needs (e.g. a webhook route
plus an outbound HTTP client for WhatsApp)."""

_REGISTRY: dict[str, ChannelRegistrar] = {}


def register_channel(name: str, registrar: ChannelRegistrar) -> None:
    """Registers a channel port under `manifest.channels`' name for it."""
    _REGISTRY[name] = registrar


def registered_channels() -> frozenset[str]:
    """Names with a registered port — used by tests and diagnostics."""
    return frozenset(_REGISTRY)


def mount_channels(app: FastAPI, bundle: LoadedBundle) -> None:
    """Mounts every registered channel port the loaded bundle declares.

    Silently skips declared channels with no registered port (e.g. `voice`
    today) — `loader.py`'s `_assert_runtime_compatible` already fail-closes
    on channels this runtime cannot serve at all; this function only wires
    up the ones that opt in via `register_channel`.
    """
    declared = {
        channel.value if hasattr(channel, "value") else str(channel)
        for channel in bundle.manifest.channels
    }
    for name in declared & _REGISTRY.keys():
        _REGISTRY[name](app, bundle)
