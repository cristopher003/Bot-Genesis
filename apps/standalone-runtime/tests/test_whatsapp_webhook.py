"""pytest — GET/POST /webhooks/whatsapp end to end over `TestClient`.

Covers the whatsapp-channel spec's HTTP-facing scenarios: verification
handshake, signed inbound processing, idempotent dedup, invalid signature
rejection, and unsupported-message-type ACKs — using the fixture bundle
under `tests/fixtures/whatsapp/bundle/` and a monkeypatched
`worker.send_channel_message` (outbound mock; no network, per the change's
Testing Strategy "Integration: webhook -> run -> outbound mock").
"""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from standalone_runtime.server import create_app
from standalone_runtime.whatsapp import worker
from standalone_runtime.whatsapp.signature import compute_signature

FIXTURES_DIR = Path(__file__).parent / "fixtures" / "whatsapp"
WHATSAPP_BUNDLE = FIXTURES_DIR / "bundle"

APP_SECRET = "test-app-secret"
VERIFY_TOKEN = "test-verify-token"
ACCESS_TOKEN = "test-access-token"
# Deliberately distinct from the inbound payload's phone_number_id.
PHONE_NUMBER_ID_ENV = "999888777"
WEBHOOK_URL = "/webhooks/whatsapp"


def _raw_fixture(name: str) -> bytes:
    return (FIXTURES_DIR / name).read_bytes()


def _signed_headers(body: bytes) -> dict[str, str]:
    return {
        "x-hub-signature-256": compute_signature(APP_SECRET, body),
        "content-type": "application/json",
    }


@pytest.fixture()
def outbound_sends(monkeypatch: pytest.MonkeyPatch) -> list[dict]:
    """Replaces the real Graph API call with an in-memory recorder."""
    sent: list[dict] = []

    def _record_channel(*, to: str, message: dict[str, Any], **_kw: Any) -> None:
        body = message.get("body") if isinstance(message.get("body"), str) else ""
        sent.append({"to": to, "text": body, "message": message})

    def _record_text(*, to: str, text: str, **_kw: Any) -> None:
        sent.append({"to": to, "text": text})

    monkeypatch.setattr(worker, "send_channel_message", _record_channel)
    monkeypatch.setattr(worker, "send_text_message", _record_text)
    return sent


def _set_whatsapp_env(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, *, enabled: bool = True
) -> None:
    monkeypatch.setenv("WHATSAPP_ENABLED", "true" if enabled else "false")
    monkeypatch.setenv("WHATSAPP_VERIFY_TOKEN", VERIFY_TOKEN)
    monkeypatch.setenv("WHATSAPP_APP_SECRET", APP_SECRET)
    monkeypatch.setenv("WHATSAPP_ACCESS_TOKEN", ACCESS_TOKEN)
    monkeypatch.setenv("WHATSAPP_PHONE_NUMBER_ID", PHONE_NUMBER_ID_ENV)
    # Keeps the idempotency SQLite file out of the read-only fixtures
    # directory and isolated per test (also exercises WHATSAPP_STATE_DIR).
    monkeypatch.setenv("WHATSAPP_STATE_DIR", str(tmp_path))


@pytest.fixture()
def client(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, outbound_sends: list[dict]
) -> Iterator[TestClient]:
    _set_whatsapp_env(monkeypatch, tmp_path)
    app = create_app(WHATSAPP_BUNDLE)
    with TestClient(app) as test_client:
        yield test_client


class TestVerificationHandshake:
    def test_correct_token_and_mode_returns_the_challenge(self, client: TestClient) -> None:
        params = {
            "hub.mode": "subscribe",
            "hub.verify_token": VERIFY_TOKEN,
            "hub.challenge": "challenge-123",
        }
        response = client.get(WEBHOOK_URL, params=params)
        assert response.status_code == 200
        assert response.text == "challenge-123"

    def test_wrong_token_is_rejected_without_the_challenge(self, client: TestClient) -> None:
        params = {
            "hub.mode": "subscribe",
            "hub.verify_token": "wrong-token",
            "hub.challenge": "challenge-123",
        }
        response = client.get(WEBHOOK_URL, params=params)
        assert response.status_code == 403
        assert "challenge-123" not in response.text

    def test_wrong_mode_is_rejected(self, client: TestClient) -> None:
        params = {
            "hub.mode": "unsubscribe",
            "hub.verify_token": VERIFY_TOKEN,
            "hub.challenge": "challenge-123",
        }
        response = client.get(WEBHOOK_URL, params=params)
        assert response.status_code == 403


class TestSignatureValidation:
    def test_invalid_signature_is_rejected_and_run_is_not_invoked(
        self, client: TestClient, outbound_sends: list[dict], monkeypatch: pytest.MonkeyPatch
    ) -> None:
        run_calls: list[object] = []
        monkeypatch.setattr(worker, "run_bundle", lambda *a, **k: run_calls.append(1))

        body = _raw_fixture("webhook-text-message.json")
        bad_headers = {
            "x-hub-signature-256": "sha256=" + "0" * 64,
            "content-type": "application/json",
        }
        response = client.post(WEBHOOK_URL, content=body, headers=bad_headers)

        assert response.status_code == 401
        assert run_calls == []
        assert outbound_sends == []

    def test_missing_signature_header_is_rejected(self, client: TestClient) -> None:
        body = _raw_fixture("webhook-text-message.json")
        headers = {"content-type": "application/json"}
        response = client.post(WEBHOOK_URL, content=body, headers=headers)
        assert response.status_code == 401


class TestInboundTextMessage:
    def test_valid_signed_text_message_acks_200_and_sends_the_reply(
        self, client: TestClient, outbound_sends: list[dict]
    ) -> None:
        body = _raw_fixture("webhook-text-message.json")
        response = client.post(WEBHOOK_URL, content=body, headers=_signed_headers(body))

        assert response.status_code == 200
        assert len(outbound_sends) == 1
        assert outbound_sends[0]["to"] == "521999999999"
        assert outbound_sends[0]["text"] == "hola"

    def test_duplicate_message_id_is_deduped_and_run_executes_at_most_once(
        self, client: TestClient, outbound_sends: list[dict]
    ) -> None:
        body = _raw_fixture("webhook-text-message.json")
        headers = _signed_headers(body)

        first = client.post(WEBHOOK_URL, content=body, headers=headers)
        second = client.post(WEBHOOK_URL, content=body, headers=headers)

        assert first.status_code == 200
        assert second.status_code == 200
        assert len(outbound_sends) == 1

    def test_unsupported_message_type_is_acked_without_running_the_flow(
        self, client: TestClient, outbound_sends: list[dict]
    ) -> None:
        body = _raw_fixture("webhook-unsupported-type.json")
        response = client.post(WEBHOOK_URL, content=body, headers=_signed_headers(body))

        assert response.status_code == 200
        assert outbound_sends == []

    def test_status_update_payload_is_acked_without_running_the_flow(
        self, client: TestClient, outbound_sends: list[dict]
    ) -> None:
        body = _raw_fixture("webhook-status-update.json")
        response = client.post(WEBHOOK_URL, content=body, headers=_signed_headers(body))

        assert response.status_code == 200
        assert outbound_sends == []

    def test_malformed_json_with_valid_signature_still_acks_200(self, client: TestClient) -> None:
        body = b"not json"
        response = client.post(WEBHOOK_URL, content=body, headers=_signed_headers(body))
        assert response.status_code == 200


class TestFeatureFlagAndFailClosedStartup:
    def test_route_is_absent_when_whatsapp_disabled(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        _set_whatsapp_env(monkeypatch, tmp_path, enabled=False)
        app = create_app(WHATSAPP_BUNDLE)
        with TestClient(app) as disabled_client:
            response = disabled_client.get(WEBHOOK_URL, params={"hub.mode": "subscribe"})
            assert response.status_code == 404

    def test_enabled_without_all_credentials_fails_closed_at_startup(
        self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
    ) -> None:
        _set_whatsapp_env(monkeypatch, tmp_path, enabled=True)
        monkeypatch.setenv("WHATSAPP_ACCESS_TOKEN", "")
        app = create_app(WHATSAPP_BUNDLE)
        with pytest.raises(Exception), TestClient(app):  # noqa: B017
            pass


class TestSessionCorrelation:
    def test_session_id_passed_to_run_bundle_is_derived_from_phone_number_id_and_sender(
        self, client: TestClient, outbound_sends: list[dict], monkeypatch: pytest.MonkeyPatch
    ) -> None:
        seen_session_ids: list[str | None] = []
        real_run_bundle = worker.run_bundle

        def _spy_run_bundle(
            bundle,
            *,
            input_text,
            variables=None,
            session_id=None,
            input_attachments=None,
        ):
            seen_session_ids.append(session_id)
            return real_run_bundle(
                bundle,
                input_text=input_text,
                variables=variables,
                session_id=session_id,
                input_attachments=input_attachments,
            )

        monkeypatch.setattr(worker, "run_bundle", _spy_run_bundle)

        body = json.loads(_raw_fixture("webhook-text-message.json"))
        raw = json.dumps(body).encode("utf-8")
        client.post(WEBHOOK_URL, content=raw, headers=_signed_headers(raw))

        assert seen_session_ids == ["whatsapp:123456789012345:521999999999"]
