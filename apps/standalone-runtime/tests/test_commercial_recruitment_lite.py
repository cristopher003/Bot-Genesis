"""Happy-path smoke for examples/commercial-recruitment-lite (Talent-parity demo)."""

from __future__ import annotations

from pathlib import Path

import pytest
from standalone_runtime.execution import run_bundle
from standalone_runtime.loader import load_bundle

REPO_ROOT = Path(__file__).resolve().parents[3]
BUNDLE = REPO_ROOT / "examples" / "commercial-recruitment-lite"


@pytest.fixture()
def bundle(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("SESSION_STATE_DIR", str(tmp_path))
    return load_bundle(BUNDLE)


def _status(result) -> str:
    return getattr(result.status, "value", result.status)


def test_happy_path_application(bundle) -> None:
    sid = "recruit-lite-1"
    turns = [
        ("hola", "menu"),
        ("opt_jobs", "consent"),
        ("consent_yes", "company"),
        ("Acme Corp", "province"),
        ("Madrid", "area"),
        ("IT", "vacancy_list"),
        ("vac_2", "vacancy_detail"),
        ("apply_yes", "cv_upload"),
        ("mi-cv.pdf", "collect_name"),
        ("Ana Pérez", "confirmation"),
    ]
    for text, expected_step in turns:
        result = run_bundle(bundle, input_text=text, session_id=sid)
        assert _status(result) == "success", result.error
        assert result.variables is not None
        assert result.variables.get("step") == expected_step
        assert result.output is not None
        assert result.output.text

    final = run_bundle(bundle, input_text="confirm_yes", session_id=sid)
    assert _status(final) == "success", final.error
    assert final.variables is not None
    assert final.variables.get("_endSession") is True
    assert "Ana Pérez" in (final.output.text or "")
    assert "Soporte IT" in (final.output.text or "")

    # Session cleared — next turn restarts at menu.
    restart = run_bundle(bundle, input_text="hola otra vez", session_id=sid)
    assert _status(restart) == "success"
    assert restart.variables is not None
    assert restart.variables.get("step") == "menu"


def test_bundle_loads_with_whatsapp_channel(bundle) -> None:
    assert "whatsapp" in [c.value if hasattr(c, "value") else c for c in bundle.manifest.channels]
