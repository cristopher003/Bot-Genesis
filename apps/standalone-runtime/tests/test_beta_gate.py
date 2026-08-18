"""Beta gate (Fase 6) — consolidated smoke/contract checks.

Reuses the example echo bundle and WhatsApp fixtures so the release matrix
has a single entrypoint beyond the broader unit suites.
"""

from __future__ import annotations

import json
import shutil
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from standalone_runtime.cli import main
from standalone_runtime.loader import load_bundle
from standalone_runtime.server import create_app
from standalone_runtime.whatsapp import worker
from standalone_runtime.whatsapp.signature import compute_signature

REPO_ROOT = Path(__file__).resolve().parents[3]
EXAMPLE_BUNDLE = REPO_ROOT / "examples" / "exported-bot"
WHATSAPP_FIXTURES = Path(__file__).parent / "fixtures" / "whatsapp"
WHATSAPP_BUNDLE = WHATSAPP_FIXTURES / "bundle"

APP_SECRET = "test-app-secret"
VERIFY_TOKEN = "test-verify-token"
ACCESS_TOKEN = "test-access-token"
PHONE_NUMBER_ID_ENV = "999888777"


def _run_payload(**overrides: object) -> dict:
    body: dict = {
        "schemaVersion": "2026-01",
        "flowId": "exported-bot-demo",
        "version": "0.1.0",
        "input": {"text": "hola"},
    }
    body.update(overrides)
    return body


class TestLinearApiAndWebchat:
    @pytest.fixture()
    def client(self) -> Iterator[TestClient]:
        app = create_app(EXAMPLE_BUNDLE)
        with TestClient(app) as test_client:
            yield test_client

    def test_health_lists_api_and_webchat(self, client: TestClient) -> None:
        body = client.get("/health").json()
        assert body["status"] == "ok"
        assert set(body["channels"]) >= {"api", "webchat"}

    def test_linear_chat_flow_success(self, client: TestClient) -> None:
        response = client.post("/run", json=_run_payload(input={"text": "beta-gate"}))
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "success"
        assert body["output"]["text"] == "beta-gate"

    def test_webchat_root_is_served(self, client: TestClient) -> None:
        response = client.get("/")
        assert response.status_code == 200
        assert "text/html" in response.headers["content-type"]
        assert "/run" in response.text


class TestFailClosedEnv:
    def test_missing_required_env_fails_at_load(self, tmp_path: Path) -> None:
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

        with pytest.raises(Exception):
            load_bundle(bundle, environ={})

        app = create_app(bundle)
        with pytest.raises(Exception), TestClient(app):  # noqa: B017
            pass


class TestWhatsAppContracts:
    def _set_env(self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
        monkeypatch.setenv("WHATSAPP_ENABLED", "true")
        monkeypatch.setenv("WHATSAPP_VERIFY_TOKEN", VERIFY_TOKEN)
        monkeypatch.setenv("WHATSAPP_APP_SECRET", APP_SECRET)
        monkeypatch.setenv("WHATSAPP_ACCESS_TOKEN", ACCESS_TOKEN)
        monkeypatch.setenv("WHATSAPP_PHONE_NUMBER_ID", PHONE_NUMBER_ID_ENV)
        monkeypatch.setenv("WHATSAPP_STATE_DIR", str(tmp_path))

    @pytest.fixture()
    def outbound_sends(self, monkeypatch: pytest.MonkeyPatch) -> list[dict]:
        sent: list[dict] = []

        def _record_channel(*, to: str, message: dict, **_kw) -> None:
            body = message.get("body") if isinstance(message.get("body"), str) else ""
            sent.append({"to": to, "text": body, "message": message})

        def _record_text(*, to: str, text: str, **_kw) -> None:
            sent.append({"to": to, "text": text})

        monkeypatch.setattr(worker, "send_channel_message", _record_channel)
        monkeypatch.setattr(worker, "send_text_message", _record_text)
        return sent

    @pytest.fixture()
    def client(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path, outbound_sends: list[dict]
    ) -> Iterator[TestClient]:
        self._set_env(monkeypatch, tmp_path)
        app = create_app(WHATSAPP_BUNDLE)
        with TestClient(app) as test_client:
            yield test_client

    def test_verify_handshake(self, client: TestClient) -> None:
        response = client.get(
            "/webhooks/whatsapp",
            params={
                "hub.mode": "subscribe",
                "hub.verify_token": VERIFY_TOKEN,
                "hub.challenge": "gate-challenge",
            },
        )
        assert response.status_code == 200
        assert response.text == "gate-challenge"

    def test_signed_inbound_and_idempotent_dedup(
        self, client: TestClient, outbound_sends: list[dict]
    ) -> None:
        body = (WHATSAPP_FIXTURES / "webhook-text-message.json").read_bytes()
        headers = {
            "x-hub-signature-256": compute_signature(APP_SECRET, body),
            "content-type": "application/json",
        }
        first = client.post("/webhooks/whatsapp", content=body, headers=headers)
        second = client.post("/webhooks/whatsapp", content=body, headers=headers)
        assert first.status_code == 200
        assert second.status_code == 200
        assert len(outbound_sends) == 1
        assert outbound_sends[0]["to"] == "521999999999"


class TestCliValidateSmoke:
    def test_cli_validate_example_bundle(self) -> None:
        with pytest.raises(SystemExit) as exc:
            main(["validate", str(EXAMPLE_BUNDLE)])
        assert exc.value.code == 0
