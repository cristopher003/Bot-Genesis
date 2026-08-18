"""pytest — standalone_runtime.whatsapp.worker: run_bundle -> outbound send glue.

Uses the real `run_bundle` against the whatsapp fixture bundle (a plain
chat_input -> chat_output echo flow) and monkeypatches
`worker.send_channel_message` / `send_text_message` to avoid any network
call — the outbound-mock half of the whatsapp-channel Testing Strategy's
"webhook -> run -> outbound mock" row is exercised end-to-end in
test_whatsapp_webhook.py instead.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from standalone_runtime.loader import load_bundle
from standalone_runtime.whatsapp import worker

WHATSAPP_BUNDLE = Path(__file__).parent / "fixtures" / "whatsapp" / "bundle"

# The fixture bundle's variables.schema.json requires these names present
# (spec: "Secrets by name only") — values are irrelevant here since
# `process_inbound_message` never reads them itself (outbound sends are
# monkeypatched away in every test below).
_FIXTURE_ENV = {
    "WHATSAPP_ENABLED": "true",
    "WHATSAPP_VERIFY_TOKEN": "test-verify-token",
    "WHATSAPP_APP_SECRET": "test-app-secret",
    "WHATSAPP_ACCESS_TOKEN": "test-access-token",
    "WHATSAPP_PHONE_NUMBER_ID": "123456789012345",
}


def _load_bundle():
    return load_bundle(WHATSAPP_BUNDLE, environ=_FIXTURE_ENV)


def _patch_outbound(monkeypatch: pytest.MonkeyPatch, sent: list[dict]) -> None:
    def _record_channel(*, to: str, message: dict[str, Any], **_kw: Any) -> None:
        body = message.get("body") if isinstance(message.get("body"), str) else ""
        sent.append({"to": to, "text": body, "message": message})

    def _record_text(*, to: str, text: str, **_kw: Any) -> None:
        sent.append({"to": to, "text": text})

    monkeypatch.setattr(worker, "send_channel_message", _record_channel)
    monkeypatch.setattr(worker, "send_text_message", _record_text)


def test_build_session_id_is_stable_per_sender_and_phone_number_id() -> None:
    assert worker.build_session_id("123", "521999") == "whatsapp:123:521999"
    assert worker.build_session_id("123", "521999") == worker.build_session_id("123", "521999")
    assert worker.build_session_id("123", "521999") != worker.build_session_id("123", "other")


def test_success_reply_echoes_run_bundle_output_text(monkeypatch: pytest.MonkeyPatch) -> None:
    sent: list[dict] = []
    _patch_outbound(monkeypatch, sent)

    worker.process_inbound_message(
        bundle=_load_bundle(),
        phone_number_id="123456789012345",
        from_wa_id="521999999999",
        text="hola",
    )

    assert [{"to": item["to"], "text": item["text"]} for item in sent] == [
        {"to": "521999999999", "text": "hola"}
    ]


def test_run_bundle_exception_sends_generic_error_text(monkeypatch: pytest.MonkeyPatch) -> None:
    sent: list[dict] = []
    _patch_outbound(monkeypatch, sent)
    monkeypatch.setattr(
        worker,
        "run_bundle",
        lambda *a, **k: (_ for _ in ()).throw(RuntimeError("boom")),
    )

    worker.process_inbound_message(
        bundle=_load_bundle(),
        phone_number_id="123456789012345",
        from_wa_id="521999999999",
        text="hola",
    )

    assert sent == [{"to": "521999999999", "text": worker.GENERIC_ERROR_REPLY_TEXT}]


def test_outbound_send_failure_is_swallowed_not_raised(monkeypatch: pytest.MonkeyPatch) -> None:
    def _raise_channel(*, to: str, message: dict[str, Any], **_kw: Any) -> None:
        raise worker.GraphApiError("network down")

    def _raise_text(*, to: str, text: str, **_kw: Any) -> None:
        raise worker.GraphApiError("network down")

    monkeypatch.setattr(worker, "send_channel_message", _raise_channel)
    monkeypatch.setattr(worker, "send_text_message", _raise_text)

    # Must not raise — worker.py's whole contract is "never escape a
    # background task" (design.md's "MUST ACK 200 quickly ... after logging").
    worker.process_inbound_message(
        bundle=_load_bundle(),
        phone_number_id="123456789012345",
        from_wa_id="521999999999",
        text="hola",
    )
