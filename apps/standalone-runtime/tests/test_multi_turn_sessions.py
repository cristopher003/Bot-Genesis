"""Multi-turn session persistence on standalone bundles."""

from __future__ import annotations

from pathlib import Path

import pytest
from standalone_runtime.execution import run_bundle
from standalone_runtime.loader import load_bundle

REPO_ROOT = Path(__file__).resolve().parents[3]
MENU_BUNDLE = REPO_ROOT / "examples" / "multi-turn-menu"
ECHO_BUNDLE = REPO_ROOT / "examples" / "exported-bot"


@pytest.fixture()
def menu_bundle(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("SESSION_STATE_DIR", str(tmp_path))
    return load_bundle(MENU_BUNDLE)


def test_three_turns_advance_step_then_end(menu_bundle) -> None:
    sid = "sess-multi-1"
    def _status(result) -> str:
        return getattr(result.status, "value", result.status)

    first = run_bundle(menu_bundle, input_text="hola", session_id=sid)
    assert _status(first) == "success"
    assert first.variables is not None
    assert first.variables.get("step") == "active"

    second = run_bundle(menu_bundle, input_text="continuar", session_id=sid)
    assert _status(second) == "success"
    assert second.variables is not None
    assert second.variables.get("step") == "done"

    third = run_bundle(menu_bundle, input_text="adios", session_id=sid)
    assert _status(third) == "success"
    assert third.variables is not None
    assert third.variables.get("_endSession") is True

    # Session cleared — next turn starts from default again.
    fourth = run_bundle(menu_bundle, input_text="otra vez", session_id=sid)
    assert _status(fourth) == "success"
    assert fourth.variables is not None
    assert fourth.variables.get("step") == "active"


def test_bundle_without_session_stays_stateless(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SESSION_STATE_DIR", str(tmp_path))
    bundle = load_bundle(ECHO_BUNDLE)
    sid = "sess-stateless"
    run_bundle(bundle, input_text="a", session_id=sid, variables={"step": "x"})
    # Echo bundle has no set_variable; without session.enabled nothing is stored.
    # A second run without request variables must not invent prior step.
    second = run_bundle(bundle, input_text="b", session_id=sid)
    status = getattr(second.status, "value", second.status)
    assert status == "success"
    assert not (second.variables or {}).get("step")
