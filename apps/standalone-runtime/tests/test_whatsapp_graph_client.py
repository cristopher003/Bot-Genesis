"""pytest — standalone_runtime.whatsapp.graph_client: outbound Graph API text send.

Uses `httpx.MockTransport` (no network) per the whatsapp-channel change's
Testing Strategy ("Integration: webhook -> run -> outbound mock").
"""

from __future__ import annotations

import json

import httpx
import pytest
from standalone_runtime.whatsapp import graph_client
from standalone_runtime.whatsapp.graph_client import GraphApiError, send_text_message


@pytest.fixture(autouse=True)
def _no_retry_backoff(monkeypatch: pytest.MonkeyPatch) -> None:
    # Bounded-retry tests below intentionally trigger every retry branch;
    # zeroing the backoff keeps the suite fast without changing the
    # attempt-count assertions (production keeps the real linear backoff).
    monkeypatch.setattr(graph_client, "_BACKOFF_SECONDS", 0.0)


def _client(handler) -> httpx.Client:
    return httpx.Client(transport=httpx.MockTransport(handler))


def test_sends_the_documented_graph_api_text_payload() -> None:
    captured: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        return httpx.Response(
            200, json={"messaging_product": "whatsapp", "messages": [{"id": "wamid.OUT"}]}
        )

    send_text_message(
        to="521999999999",
        text="hola de vuelta",
        phone_number_id="123456789012345",
        access_token="test-access-token",
        client=_client(handler),
    )

    assert len(captured) == 1
    request = captured[0]
    assert request.url.path == "/v20.0/123456789012345/messages"
    assert request.headers["authorization"] == "Bearer test-access-token"
    body = json.loads(request.content)
    assert body == {
        "messaging_product": "whatsapp",
        "to": "521999999999",
        "type": "text",
        "text": {"body": "hola de vuelta"},
    }


def test_defaults_phone_number_id_and_token_from_environment(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("WHATSAPP_PHONE_NUMBER_ID", "999888777")
    monkeypatch.setenv("WHATSAPP_ACCESS_TOKEN", "env-token")
    captured: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        return httpx.Response(200, json={})

    send_text_message(to="521999999999", text="hola", client=_client(handler))

    assert captured[0].url.path == "/v20.0/999888777/messages"
    assert captured[0].headers["authorization"] == "Bearer env-token"


def test_never_logs_or_raises_the_access_token_on_failure(caplog: pytest.LogCaptureFixture) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(400, json={"error": {"message": "bad request"}})

    with pytest.raises(GraphApiError):
        send_text_message(
            to="521999999999",
            text="hola",
            phone_number_id="123",
            access_token="super-secret-token",
            client=_client(handler),
        )
    assert "super-secret-token" not in caplog.text


def test_retries_bounded_on_429_then_succeeds() -> None:
    attempts: list[int] = []

    def handler(request: httpx.Request) -> httpx.Response:
        attempts.append(1)
        if len(attempts) < 2:
            return httpx.Response(429, json={"error": "rate limited"})
        return httpx.Response(200, json={})

    send_text_message(
        to="521999999999",
        text="hola",
        phone_number_id="123",
        access_token="tok",
        client=_client(handler),
    )
    assert len(attempts) == 2


def test_gives_up_after_bounded_retries_on_persistent_5xx() -> None:
    attempts: list[int] = []

    def handler(request: httpx.Request) -> httpx.Response:
        attempts.append(1)
        return httpx.Response(503, json={"error": "unavailable"})

    with pytest.raises(GraphApiError):
        send_text_message(
            to="521999999999",
            text="hola",
            phone_number_id="123",
            access_token="tok",
            client=_client(handler),
        )
    assert len(attempts) == 3  # bounded — never an infinite retry loop


def test_non_retryable_4xx_fails_fast_without_retrying() -> None:
    attempts: list[int] = []

    def handler(request: httpx.Request) -> httpx.Response:
        attempts.append(1)
        return httpx.Response(401, json={"error": "unauthorized"})

    with pytest.raises(GraphApiError):
        send_text_message(
            to="521999999999",
            text="hola",
            phone_number_id="123",
            access_token="tok",
            client=_client(handler),
        )
    assert len(attempts) == 1
