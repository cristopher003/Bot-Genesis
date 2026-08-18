"""pytest — standalone_runtime.channels: the channel-port registry mechanics.

`standalone_runtime.whatsapp` (whatsapp-channel change) is now a real
registrant — importing `standalone_runtime.server` (as any test module
using `create_app` does, including this one) registers "whatsapp" as a
process-global side effect. This module asserts that registration exists
rather than asserting the registry is empty (that invariant only held
before any channel module existed — see channels.py's docstring history).
"""

from __future__ import annotations

from fastapi import FastAPI
from standalone_runtime import server as _server  # noqa: F401 -- side effect: registers "whatsapp"
from standalone_runtime.channels import mount_channels, register_channel, registered_channels
from standalone_runtime.loader import LoadedBundle


def _fake_bundle(channels: list[str]) -> LoadedBundle:
    manifest = type("Manifest", (), {"channels": channels})()
    return type("Bundle", (), {"manifest": manifest})()  # type: ignore[return-value]


def test_whatsapp_channel_is_registered_via_server_import() -> None:
    assert "whatsapp" in registered_channels()


def test_mounting_a_bundle_that_declares_no_registered_channel_is_a_no_op() -> None:
    app = FastAPI()
    before = {route.path for route in app.routes}
    mount_channels(app, _fake_bundle(["api", "webchat"]))  # must not raise; no route added
    after = {route.path for route in app.routes}
    assert after == before


def test_register_channel_is_invoked_only_for_declared_channels() -> None:
    calls: list[str] = []
    register_channel("__test_channel__", lambda app, bundle: calls.append("mounted"))
    try:
        app = FastAPI()
        mount_channels(app, _fake_bundle(["api", "webchat"]))
        assert calls == []  # bundle does not declare "__test_channel__"

        mount_channels(app, _fake_bundle(["api", "__test_channel__"]))
        assert calls == ["mounted"]
    finally:
        # Registry is process-global; keep tests isolated from one another.
        from standalone_runtime.channels import _REGISTRY

        _REGISTRY.pop("__test_channel__", None)
