"""Outbound WhatsApp Cloud API (Graph API) message sends + media fetch."""

from __future__ import annotations

import logging
import os
import time
from typing import Any

import httpx

logger = logging.getLogger("standalone_runtime.whatsapp")

GRAPH_API_VERSION = "v20.0"
GRAPH_API_BASE_URL = f"https://graph.facebook.com/{GRAPH_API_VERSION}"

_MAX_ATTEMPTS = 3
_RETRYABLE_STATUS_CODES = frozenset({429, 500, 502, 503, 504})
_BACKOFF_SECONDS = 1.0


class GraphApiError(Exception):
    """Raised when the Graph API send/fetch fails after bounded retries."""


def _credentials(
    *, phone_number_id: str | None, access_token: str | None
) -> tuple[str, str]:
    resolved_phone = phone_number_id or os.environ.get("WHATSAPP_PHONE_NUMBER_ID", "")
    resolved_token = access_token or os.environ.get("WHATSAPP_ACCESS_TOKEN", "")
    return resolved_phone, resolved_token


def _post_with_retries(
    *,
    url: str,
    body: dict[str, Any],
    headers: dict[str, str],
    client: httpx.Client | None,
) -> None:
    owns_client = client is None
    http_client = client if client is not None else httpx.Client(timeout=10.0)
    try:
        last_error: Exception | None = None
        for attempt in range(1, _MAX_ATTEMPTS + 1):
            try:
                response = http_client.post(url, json=body, headers=headers)
            except httpx.HTTPError as exc:
                last_error = exc
                logger.warning(
                    "whatsapp graph send attempt %d/%d failed: network error",
                    attempt,
                    _MAX_ATTEMPTS,
                )
            else:
                if response.status_code < 400:
                    return
                retryable = response.status_code in _RETRYABLE_STATUS_CODES
                if not retryable or attempt == _MAX_ATTEMPTS:
                    logger.error(
                        "whatsapp graph send failed with status %d after %d attempt(s)",
                        response.status_code,
                        attempt,
                    )
                    raise GraphApiError(f"Graph API send failed with status {response.status_code}")
                last_error = GraphApiError(f"Graph API transient status {response.status_code}")
            if attempt < _MAX_ATTEMPTS:
                time.sleep(_BACKOFF_SECONDS * attempt)
        raise GraphApiError("Graph API send failed after retries") from last_error
    finally:
        if owns_client:
            http_client.close()


def send_text_message(
    *,
    to: str,
    text: str,
    phone_number_id: str | None = None,
    access_token: str | None = None,
    client: httpx.Client | None = None,
) -> None:
    """`POST /{phone_number_id}/messages` — plain text body."""
    send_channel_message(
        to=to,
        message={"kind": "text", "body": text},
        phone_number_id=phone_number_id,
        access_token=access_token,
        client=client,
    )


def _interactive_body(message: dict[str, Any]) -> dict[str, Any]:
    interactive_type = message.get("interactiveType") or "button"
    body_text = message.get("body") if isinstance(message.get("body"), str) else ""
    action = message.get("action") if isinstance(message.get("action"), dict) else {}
    if interactive_type == "list":
        sections = action.get("sections") if isinstance(action.get("sections"), list) else []
        button_label = action.get("button") if isinstance(action.get("button"), str) else "Opciones"
        return {
            "type": "interactive",
            "interactive": {
                "type": "list",
                "body": {"text": body_text},
                "action": {"button": button_label, "sections": sections},
            },
        }
    buttons_in = action.get("buttons") if isinstance(action.get("buttons"), list) else []
    buttons = []
    for item in buttons_in[:3]:
        if not isinstance(item, dict):
            continue
        reply_id = item.get("id")
        title = item.get("title")
        if isinstance(reply_id, str) and isinstance(title, str):
            buttons.append({"type": "reply", "reply": {"id": reply_id, "title": title[:20]}})
    return {
        "type": "interactive",
        "interactive": {
            "type": "button",
            "body": {"text": body_text},
            "action": {"buttons": buttons},
        },
    }


def _media_body(message: dict[str, Any]) -> dict[str, Any]:
    media_type = message.get("mediaType") or "document"
    if media_type not in {"image", "document", "audio", "video"}:
        media_type = "document"
    url = message.get("url") if isinstance(message.get("url"), str) else ""
    payload: dict[str, Any] = {"link": url} if url else {}
    if isinstance(message.get("caption"), str) and media_type in {"image", "document", "video"}:
        payload["caption"] = message["caption"]
    if isinstance(message.get("filename"), str) and media_type == "document":
        payload["filename"] = message["filename"]
    return {"type": media_type, media_type: payload}


def send_channel_message(
    *,
    to: str,
    message: dict[str, Any],
    phone_number_id: str | None = None,
    access_token: str | None = None,
    client: httpx.Client | None = None,
) -> None:
    """Send one ChannelMessage (text | interactive | media) via Graph API."""
    resolved_phone, resolved_token = _credentials(
        phone_number_id=phone_number_id, access_token=access_token
    )
    url = f"{GRAPH_API_BASE_URL}/{resolved_phone}/messages"
    kind = message.get("kind")
    if kind == "interactive":
        typed = _interactive_body(message)
    elif kind == "media":
        typed = _media_body(message)
    else:
        body_text = message.get("body") if isinstance(message.get("body"), str) else ""
        typed = {"type": "text", "text": {"body": body_text}}
    body = {
        "messaging_product": "whatsapp",
        "to": to,
        **typed,
    }
    headers = {"Authorization": f"Bearer {resolved_token}"}
    _post_with_retries(url=url, body=body, headers=headers, client=client)


def fetch_media(
    *,
    media_id: str,
    access_token: str | None = None,
    client: httpx.Client | None = None,
) -> bytes:
    """Download media bytes for a WhatsApp media id (two-step Graph API)."""
    _, resolved_token = _credentials(phone_number_id=None, access_token=access_token)
    headers = {"Authorization": f"Bearer {resolved_token}"}
    owns_client = client is None
    http_client = client if client is not None else httpx.Client(timeout=20.0)
    try:
        meta = http_client.get(f"{GRAPH_API_BASE_URL}/{media_id}", headers=headers)
        if meta.status_code >= 400:
            raise GraphApiError(f"Graph API media meta failed with status {meta.status_code}")
        data = meta.json()
        download_url = data.get("url") if isinstance(data, dict) else None
        if not isinstance(download_url, str) or not download_url:
            raise GraphApiError("Graph API media meta missing url")
        content = http_client.get(download_url, headers=headers)
        if content.status_code >= 400:
            raise GraphApiError(f"Graph API media download failed with status {content.status_code}")
        return content.content
    finally:
        if owns_client:
            http_client.close()
