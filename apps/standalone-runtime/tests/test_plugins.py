"""Standalone loads signed plugins before validating / executing bundles."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from flow_executor.nodes import NODE_EXECUTORS
from standalone_runtime.loader import load_bundle
from standalone_runtime.plugins import ensure_plugins_loaded, reset_plugins_for_tests

REPO = Path(__file__).resolve().parents[3]
DEMO = REPO / "examples" / "plugins" / "demo-echo"
DEMO_PUBLIC_HEX = "81dfefc6606d8341964cb7bfe916c4737d6c215bf8a658c43f9c7a5a3bf6d2e0"


@pytest.fixture(autouse=True)
def _reset():
    reset_plugins_for_tests()
    NODE_EXECUTORS.pop("demo_echo", None)
    yield
    reset_plugins_for_tests()
    NODE_EXECUTORS.pop("demo_echo", None)


def _write_plugin_bundle(directory: Path) -> None:
    canvas = {
        "schemaVersion": "2026-01",
        "canvasId": "plugin-demo",
        "nodes": [
            {"id": "in", "type": "chat_input", "position": {"x": 0, "y": 0}, "data": {}},
            {"id": "echo", "type": "demo_echo", "position": {"x": 160, "y": 0}, "data": {}},
            {"id": "out", "type": "chat_output", "position": {"x": 320, "y": 0}, "data": {}},
        ],
        "edges": [
            {
                "id": "e1",
                "source": "in",
                "target": "echo",
                "sourceHandle": "text",
                "targetHandle": "in",
            },
            {
                "id": "e2",
                "source": "echo",
                "target": "out",
                "sourceHandle": "out",
                "targetHandle": "response",
            },
        ],
    }
    flow = {
        "schemaVersion": "2026-01",
        "flowId": "plugin-demo",
        "version": "0.0.1",
        "nodes": [
            {"id": "echo", "type": "demo_echo", "config": {}, "inputs": ["in"], "outputs": ["out"]},
            {"id": "in", "type": "chat_input", "config": {}, "inputs": [], "outputs": ["text"]},
            {"id": "out", "type": "chat_output", "config": {}, "inputs": ["response"], "outputs": []},
        ],
        "edges": [
            {"from": {"node": "in", "port": "text"}, "to": {"node": "echo", "port": "in"}},
            {"from": {"node": "echo", "port": "out"}, "to": {"node": "out", "port": "response"}},
        ],
    }
    # Match compileCanvas sort order (by node id): echo, in, out already correct for edges
    # Rebuild flow via known order from canvas compiler expectations:
    flow["nodes"] = sorted(flow["nodes"], key=lambda n: n["id"])
    manifest = {
        "botId": "plugin-demo",
        "name": "Plugin demo",
        "version": "0.0.1",
        "schemaVersion": "2026-01",
        "runtime": {"type": "standalone-python", "minVersion": "0.1.0"},
        "capabilities": ["chat"],
        "providers": {},
        "requiredEnv": [],
        "channels": ["api"],
    }
    variables = {"schemaVersion": "2026-01", "required": []}
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "canvas.json").write_text(json.dumps(canvas), encoding="utf-8")
    (directory / "flow.ir.json").write_text(json.dumps(flow), encoding="utf-8")
    (directory / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    (directory / "variables.schema.json").write_text(json.dumps(variables), encoding="utf-8")


def test_bundle_with_plugin_type_fails_without_plugins(tmp_path: Path) -> None:
    bundle_dir = tmp_path / "bundle"
    _write_plugin_bundle(bundle_dir)
    with pytest.raises(Exception):
        load_bundle(bundle_dir)


def test_load_plugins_then_validate_and_execute(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from flow_executor import execute

    monkeypatch.setenv("BOT_GENESIS_PLUGIN_DIRS", str(DEMO))
    monkeypatch.setenv("BOT_GENESIS_PLUGIN_PUBLIC_KEY", DEMO_PUBLIC_HEX)
    ensure_plugins_loaded()

    bundle_dir = tmp_path / "bundle"
    _write_plugin_bundle(bundle_dir)
    bundle = load_bundle(bundle_dir)
    result = execute(bundle.flow_ir, input_text="hola")
    assert result.status == "success"
    assert (result.output or {}).get("text") == "[echo] hola"
