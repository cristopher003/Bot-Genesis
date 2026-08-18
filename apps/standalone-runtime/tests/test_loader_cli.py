"""pytest — standalone loader/CLI bundle validation (export-import-bundle)."""

from __future__ import annotations

import json
import shutil
from pathlib import Path

import pytest
from standalone_runtime.cli import main
from standalone_runtime.errors import BundleLoadError
from standalone_runtime.loader import load_bundle

REPO_ROOT = Path(__file__).resolve().parents[3]
EXAMPLE_BUNDLE = REPO_ROOT / "examples" / "exported-bot"


def test_load_valid_example_bundle() -> None:
    loaded = load_bundle(EXAMPLE_BUNDLE, environ={})
    assert loaded.manifest.botId == "exported-bot-demo"
    assert loaded.flow_ir.nodes[0].type == "chat_input"


def test_rejects_unsupported_schema_version(tmp_path: Path) -> None:
    shutil.copytree(EXAMPLE_BUNDLE, tmp_path / "bundle", dirs_exist_ok=True)
    bundle = tmp_path / "bundle"
    manifest = json.loads((bundle / "manifest.json").read_text(encoding="utf-8"))
    manifest["schemaVersion"] = "1999-01"
    (bundle / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")

    with pytest.raises(BundleLoadError) as exc:
        load_bundle(bundle, environ={})
    codes = {d.code for d in exc.value.diagnostics}
    assert "UNSUPPORTED_SCHEMA" in codes or "INVALID_MANIFEST" in codes


def test_rejects_missing_required_env(tmp_path: Path) -> None:
    shutil.copytree(EXAMPLE_BUNDLE, tmp_path / "bundle", dirs_exist_ok=True)
    bundle = tmp_path / "bundle"
    (bundle / "variables.schema.json").write_text(
        json.dumps(
            {
                "schemaVersion": "2026-01",
                "required": [
                    {"name": "OPENAI_API_KEY", "type": "secret", "description": "API key for OpenAI"},
                ],
            }
        ),
        encoding="utf-8",
    )
    manifest = json.loads((bundle / "manifest.json").read_text(encoding="utf-8"))
    manifest["requiredEnv"] = ["OPENAI_API_KEY"]
    (bundle / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")

    with pytest.raises(BundleLoadError) as exc:
        load_bundle(bundle, environ={})
    assert any(d.code == "MISSING_ENV" for d in exc.value.diagnostics)

    with pytest.raises(BundleLoadError):
        load_bundle(bundle, environ={"OPENAI_API_KEY": "   "})

    loaded = load_bundle(bundle, environ={"OPENAI_API_KEY": "present"})
    assert loaded.manifest.requiredEnv == ["OPENAI_API_KEY"]


def test_cli_validate_success() -> None:
    with pytest.raises(SystemExit) as exc:
        main(["validate", str(EXAMPLE_BUNDLE)])
    assert exc.value.code == 0


def test_cli_validate_failure(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    empty = tmp_path / "empty"
    empty.mkdir()
    with pytest.raises(SystemExit) as exc:
        main(["validate", str(empty)])
    assert exc.value.code == 1
    err = capsys.readouterr().err
    assert "MISSING_FILE" in err or "Required file missing" in err


class TestServeSubcommand:
    """`bot-genesis-run serve` (task 3/4: CLI + fail-closed startup gate).

    `uvicorn.run()` is monkeypatched everywhere here — these tests assert
    the CLI's own pre-validation and argument wiring, never bind a real
    socket. `server.py`'s own TestClient-based tests (test_server.py) cover
    the ASGI app's runtime behaviour once served.
    """

    def test_serve_pre_validates_and_hands_off_to_uvicorn_on_success(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        calls: list[dict] = []

        def fake_run(app: object, **kwargs: object) -> None:
            calls.append({"app": app, **kwargs})

        monkeypatch.setattr("uvicorn.run", fake_run)

        with pytest.raises(SystemExit) as exc:
            main(["serve", str(EXAMPLE_BUNDLE), "--host", "127.0.0.1", "--port", "9001"])
        assert exc.value.code == 0
        assert len(calls) == 1
        assert calls[0]["host"] == "127.0.0.1"
        assert calls[0]["port"] == 9001

    def test_serve_defaults_to_0_0_0_0_port_8080(self, monkeypatch: pytest.MonkeyPatch) -> None:
        calls: list[dict] = []
        monkeypatch.setattr("uvicorn.run", lambda app, **kwargs: calls.append(kwargs))

        with pytest.raises(SystemExit) as exc:
            main(["serve", str(EXAMPLE_BUNDLE)])
        assert exc.value.code == 0
        assert calls == [{"host": "0.0.0.0", "port": 8080}]

    def test_serve_fails_closed_on_an_invalid_bundle_without_starting_uvicorn(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
    ) -> None:
        calls: list[object] = []
        monkeypatch.setattr("uvicorn.run", lambda *a, **k: calls.append((a, k)))

        empty = tmp_path / "empty"
        empty.mkdir()
        with pytest.raises(SystemExit) as exc:
            main(["serve", str(empty)])
        assert exc.value.code == 1
        assert calls == []
        err = capsys.readouterr().err
        assert "MISSING_FILE" in err or "Required file missing" in err
