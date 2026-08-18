"""Tests for signed node plugins (Ed25519 + HMAC legacy)."""

from __future__ import annotations

from pathlib import Path

import pytest
from flow_executor.nodes import NODE_EXECUTORS
from flow_executor.plugins import (
    PluginLoadError,
    compute_plugin_signature,
    compute_plugin_signature_hmac,
    load_plugin_directory,
    parse_ed25519_public_key_hex,
    register_node_executor,
)

REPO = Path(__file__).resolve().parents[3]
DEMO = REPO / "examples" / "plugins" / "demo-echo"
HMAC_KEY = b"test-plugin-signing-key"
# Dev-only fixture keypair committed with demo-echo Ed25519 signature.
DEMO_PUBLIC_HEX = "81dfefc6606d8341964cb7bfe916c4737d6c215bf8a658c43f9c7a5a3bf6d2e0"
DEMO_PRIVATE_HEX = "1cca51636e751bc86de836806e1c1b753a0588ea49548e2946641545b609d254"


@pytest.fixture(autouse=True)
def _cleanup_demo_echo():
    yield
    NODE_EXECUTORS.pop("demo_echo", None)
    NODE_EXECUTORS.pop("acme_temp", None)


def test_demo_echo_ed25519_signature_matches_file() -> None:
    from flow_executor.plugins import parse_ed25519_private_key_hex

    expected = compute_plugin_signature(
        (DEMO / "plugin.json").read_bytes(),
        (DEMO / "plugin.py").read_bytes(),
        private_key=parse_ed25519_private_key_hex(DEMO_PRIVATE_HEX),
    )
    assert (DEMO / "signature.sig").read_text(encoding="utf-8").strip() == expected


def test_load_signed_demo_echo_ed25519() -> None:
    public_key = parse_ed25519_public_key_hex(DEMO_PUBLIC_HEX)
    registered = load_plugin_directory(DEMO, public_key=public_key)
    assert registered[0]["type"] == "demo_echo"
    assert "demo_echo" in NODE_EXECUTORS


def test_reject_bad_ed25519_signature(tmp_path: Path) -> None:
    target = tmp_path / "bad"
    target.mkdir()
    (target / "plugin.json").write_text((DEMO / "plugin.json").read_text(encoding="utf-8"), encoding="utf-8")
    (target / "plugin.py").write_text((DEMO / "plugin.py").read_text(encoding="utf-8"), encoding="utf-8")
    (target / "signature.sig").write_text("ed25519:" + ("00" * 64), encoding="utf-8")
    with pytest.raises(PluginLoadError, match="signature"):
        load_plugin_directory(target, public_key=parse_ed25519_public_key_hex(DEMO_PUBLIC_HEX))


def test_legacy_hmac_still_accepted(tmp_path: Path) -> None:
    target = tmp_path / "hmac"
    target.mkdir()
    plugin_json = (DEMO / "plugin.json").read_bytes()
    plugin_py = (DEMO / "plugin.py").read_bytes()
    (target / "plugin.json").write_bytes(plugin_json)
    (target / "plugin.py").write_bytes(plugin_py)
    sig = compute_plugin_signature_hmac(plugin_json, plugin_py, signing_key=HMAC_KEY)
    (target / "signature.sig").write_text(sig, encoding="utf-8")
    registered = load_plugin_directory(target, signing_key=HMAC_KEY)
    assert registered[0]["type"] == "demo_echo"


def test_reject_core_collision() -> None:
    async def _noop(*, node, state, ctx):  # noqa: ANN001
        return {}

    with pytest.raises(PluginLoadError, match="already registered"):
        register_node_executor("http_tool", _noop)


def test_unsigned_requires_flag(tmp_path: Path) -> None:
    target = tmp_path / "unsigned"
    target.mkdir()
    (target / "plugin.json").write_text(
        '{"schemaVersion":"2026-01","id":"t","version":"1.0.0","nodes":[{"type":"acme_temp","inputs":["in"],"outputs":["out"],"entry":"plugin:execute"}]}',
        encoding="utf-8",
    )
    (target / "plugin.py").write_text(
        "async def execute(*, node, state, ctx):\n    return {}\n",
        encoding="utf-8",
    )
    with pytest.raises(PluginLoadError, match="signing not configured"):
        load_plugin_directory(target, signing_key=None, public_key=None, allow_unsigned=False)
    registered = load_plugin_directory(target, signing_key=None, public_key=None, allow_unsigned=True)
    assert registered[0]["type"] == "acme_temp"
