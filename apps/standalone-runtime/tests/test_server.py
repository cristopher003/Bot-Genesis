"""pytest — standalone_runtime.server: `/`, `/health`, `/run` over
`fastapi.testclient.TestClient` (export-import-bundle's "Ejemplo Docker y
round-trip" + "Loader y CLI autónomos" requirements, HTTP surface).

`create_app`'s lifespan is the fail-closed startup gate documented in
`server.py` — every test here goes through the real `TestClient(app)`
context manager so that gate genuinely runs, exactly as it would under
`bot-genesis-run serve` / uvicorn.
"""

from __future__ import annotations

import json
import shutil
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from standalone_runtime.server import create_app

REPO_ROOT = Path(__file__).resolve().parents[3]
EXAMPLE_BUNDLE = REPO_ROOT / "examples" / "exported-bot"


def _run_payload(**overrides: object) -> dict:
    body: dict = {
        "schemaVersion": "2026-01",
        "flowId": "exported-bot-demo",
        "version": "0.1.0",
        "input": {"text": "hola"},
    }
    body.update(overrides)
    return body


@pytest.fixture()
def client() -> Iterator[TestClient]:
    app = create_app(EXAMPLE_BUNDLE)
    with TestClient(app) as test_client:
        yield test_client


class TestStartupValidationGate:
    def test_valid_bundle_boots_and_health_reports_it(self, client: TestClient) -> None:
        response = client.get("/health")
        assert response.status_code == 200
        body = response.json()
        assert body == {
            "status": "ok",
            "botId": "exported-bot-demo",
            "name": "Exported Bot Demo",
            "version": "0.1.0",
            "flowId": "exported-bot-demo",
            "runtimeVersion": body["runtimeVersion"],
            "channels": ["api", "webchat"],
        }

    def test_ready_probe_returns_ready_when_bundle_is_loaded(self, client: TestClient) -> None:
        response = client.get("/ready")
        assert response.status_code == 200
        assert response.json() == {"status": "ready"}

    def test_invalid_bundle_directory_fails_closed_at_startup(self, tmp_path: Path) -> None:
        empty = tmp_path / "empty-bundle"
        empty.mkdir()
        app = create_app(empty)
        # noqa: B017 -- Starlette re-raises the lifespan's BundleLoadError as-is
        with pytest.raises(Exception), TestClient(app):  # noqa: B017
            pass

    def test_missing_required_env_fails_closed_at_startup(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        bundle = tmp_path / "bundle"
        shutil.copytree(EXAMPLE_BUNDLE, bundle)
        variables = json.loads((bundle / "variables.schema.json").read_text(encoding="utf-8"))
        variables["required"] = [
            {"name": "OPENAI_API_KEY", "type": "secret", "description": "API key"}
        ]
        (bundle / "variables.schema.json").write_text(json.dumps(variables), encoding="utf-8")
        manifest = json.loads((bundle / "manifest.json").read_text(encoding="utf-8"))
        manifest["requiredEnv"] = ["OPENAI_API_KEY"]
        (bundle / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")

        monkeypatch.delenv("OPENAI_API_KEY", raising=False)
        app = create_app(bundle)
        with pytest.raises(Exception), TestClient(app):  # noqa: B017
            pass


class TestWebchatRoot:
    def test_root_serves_the_static_webchat_html(self, client: TestClient) -> None:
        response = client.get("/")
        assert response.status_code == 200
        assert "text/html" in response.headers["content-type"]
        assert "<html" in response.text.lower()
        assert "/run" in response.text
        assert "/health" in response.text


class TestRunEndpoint:
    def test_executes_the_loaded_bundle_end_to_end(self, client: TestClient) -> None:
        response = client.post("/run", json=_run_payload())
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "success"
        assert body["output"]["text"] == "hola"
        assert body["sessionId"]

    def test_echoes_a_caller_supplied_session_id(self, client: TestClient) -> None:
        response = client.post("/run", json=_run_payload(sessionId="session-abc"))
        assert response.status_code == 200
        assert response.json()["sessionId"] == "session-abc"

    def test_rejects_flow_id_mismatch_with_409(self, client: TestClient) -> None:
        response = client.post("/run", json=_run_payload(flowId="not-this-bundle"))
        assert response.status_code == 409
        detail = response.json()["detail"]
        assert detail["expectedFlowId"] == "exported-bot-demo"
        assert detail["expectedVersion"] == "0.1.0"

    def test_rejects_version_mismatch_with_409(self, client: TestClient) -> None:
        response = client.post("/run", json=_run_payload(version="9.9.9"))
        assert response.status_code == 409

    def test_rejects_inline_flow_ir_with_400(self, client: TestClient) -> None:
        response = client.post(
            "/run",
            json=_run_payload(
                flowIr={
                    "schemaVersion": "2026-01",
                    "flowId": "exported-bot-demo",
                    "version": "0.1.0",
                    "nodes": [],
                    "edges": [],
                }
            ),
        )
        assert response.status_code == 400

    def test_rejects_secret_overlay_with_400(self, client: TestClient) -> None:
        payload = _run_payload(secretOverlay={"OPENAI_API_KEY": "sk-test"})
        response = client.post("/run", json=payload)
        assert response.status_code == 400

    def test_rejects_malformed_body_with_422(self, client: TestClient) -> None:
        response = client.post("/run", json={"flowId": "exported-bot-demo"})
        assert response.status_code == 422
