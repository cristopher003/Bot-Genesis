"""WhatsApp rich outbound + inbound interactive/attachments."""

from __future__ import annotations

import json
from pathlib import Path

import httpx
import pytest
from standalone_runtime.whatsapp.graph_client import fetch_media, send_channel_message
from standalone_runtime.whatsapp.router import _extract_inbound_turn, _iter_inbound_turns


def test_extract_button_reply() -> None:
    turn = _extract_inbound_turn(
        {
            "type": "interactive",
            "interactive": {"button_reply": {"id": "opt_1", "title": "Uno"}},
        }
    )
    assert turn == ("opt_1", [])


def test_extract_document() -> None:
    turn = _extract_inbound_turn(
        {
            "type": "document",
            "document": {
                "id": "media-1",
                "mime_type": "application/pdf",
                "filename": "cv.pdf",
                "caption": "mi cv",
            },
        }
    )
    assert turn is not None
    text, attachments = turn
    assert text == "mi cv"
    assert attachments[0]["channelMediaId"] == "media-1"
    assert attachments[0]["filename"] == "cv.pdf"


def test_iter_inbound_turns_from_payload() -> None:
    payload = {
        "entry": [
            {
                "changes": [
                    {
                        "value": {
                            "metadata": {"phone_number_id": "123"},
                            "messages": [
                                {
                                    "id": "wamid.1",
                                    "from": "54911",
                                    "type": "interactive",
                                    "interactive": {"list_reply": {"id": "row_a", "title": "A"}},
                                }
                            ],
                        }
                    }
                ]
            }
        ]
    }
    turns = list(_iter_inbound_turns(payload))
    assert turns == [("123", "54911", "wamid.1", "row_a", [])]


def test_send_interactive_button_payload() -> None:
    recorded: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        recorded.append(json.loads(request.content.decode()))
        return httpx.Response(200, json={"messages": [{"id": "ok"}]})

    transport = httpx.MockTransport(handler)
    with httpx.Client(transport=transport) as client:
        send_channel_message(
            to="54911",
            message={
                "kind": "interactive",
                "interactiveType": "button",
                "body": "Elige",
                "action": {"buttons": [{"id": "a", "title": "A"}]},
            },
            phone_number_id="pn",
            access_token="token",
            client=client,
        )
    assert recorded[0]["type"] == "interactive"
    assert recorded[0]["interactive"]["type"] == "button"
    assert recorded[0]["interactive"]["action"]["buttons"][0]["reply"]["id"] == "a"


def test_fetch_media_two_step() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/media-9"):
            return httpx.Response(200, json={"url": "https://cdn.example/file.bin"})
        if "cdn.example" in str(request.url):
            return httpx.Response(200, content=b"%PDF-1.4")
        return httpx.Response(404)

    transport = httpx.MockTransport(handler)
    with httpx.Client(transport=transport) as client:
        data = fetch_media(media_id="media-9", access_token="token", client=client)
    assert data.startswith(b"%PDF")


def test_unsupported_sticker_skipped(tmp_path: Path) -> None:
    payload = {
        "entry": [
            {
                "changes": [
                    {
                        "value": {
                            "metadata": {"phone_number_id": "123"},
                            "messages": [
                                {"id": "wamid.x", "from": "1", "type": "sticker", "sticker": {}}
                            ],
                        }
                    }
                ]
            }
        ]
    }
    assert list(_iter_inbound_turns(payload)) == []
