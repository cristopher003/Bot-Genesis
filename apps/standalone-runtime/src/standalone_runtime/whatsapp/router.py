"""WhatsApp Cloud API webhook — `GET` verification handshake + `POST` inbound events.

Mounted only when the loaded bundle declares the `whatsapp` channel (via
`channels.mount_channels`, gated by `loader._SERVED_CHANNELS`) AND
`WHATSAPP_ENABLED` is truthy (design.md's rollout flag) — see
`mount_whatsapp_routes` below, the function registered with
`channels.register_channel`.
"""

from __future__ import annotations

import hmac
import json
import logging
import os
from collections.abc import Iterator, Mapping
from pathlib import Path
from typing import Any

from fastapi import APIRouter, BackgroundTasks, FastAPI, Request, Response
from fastapi.responses import PlainTextResponse

from ..loader import LoadedBundle
from .idempotency import DEFAULT_IDEMPOTENCY_DB_FILENAME, IdempotencyStore
from .signature import verify_signature
from .worker import process_inbound_message

logger = logging.getLogger("standalone_runtime.whatsapp")

WEBHOOK_PATH = "/webhooks/whatsapp"

_TRUE_VALUES = frozenset({"1", "true", "yes", "on"})
_REQUIRED_CREDENTIAL_ENV_NAMES = (
    "WHATSAPP_VERIFY_TOKEN",
    "WHATSAPP_APP_SECRET",
    "WHATSAPP_ACCESS_TOKEN",
    "WHATSAPP_PHONE_NUMBER_ID",
)


def is_enabled(environ: Mapping[str, str] | None = None) -> bool:
    """`WHATSAPP_ENABLED` feature flag (design.md: "default false until configured")."""
    env = environ if environ is not None else os.environ
    return env.get("WHATSAPP_ENABLED", "").strip().lower() in _TRUE_VALUES


def _state_db_path(bundle: LoadedBundle, environ: Mapping[str, str] | None = None) -> Path:
    """Resolves the idempotency SQLite file location.

    `WHATSAPP_STATE_DIR` takes precedence when set — required in any
    deployment that mounts the bundle directory read-only (e.g. the
    generated deploy pack's `./bundle:/bundle:ro` volume), since the
    default below writes into `bundle.directory` (conceptually "BUNDLE_DIR",
    per the beta plan). `loader.OPTIONAL_DIRECTORY_SIDECARS` allowlists the
    default filename so a restart against the same bundle directory does
    not fail the bundle-file allowlist gate.
    """
    env = environ if environ is not None else os.environ
    state_dir = env.get("WHATSAPP_STATE_DIR", "").strip()
    directory = Path(state_dir) if state_dir else bundle.directory
    return directory / DEFAULT_IDEMPOTENCY_DB_FILENAME


def _extract_inbound_turn(
    message: dict[str, Any],
) -> tuple[str, list[dict[str, Any]]] | None:
    """Normalize WA message → `(text, attachments)` or None if unsupported."""
    message_type = message.get("type")
    if message_type == "text":
        text = (message.get("text") or {}).get("body")
        if isinstance(text, str) and text:
            return text, []
        return None
    if message_type == "interactive":
        interactive = message.get("interactive") or {}
        if not isinstance(interactive, dict):
            return None
        reply = interactive.get("button_reply") or interactive.get("list_reply") or {}
        if not isinstance(reply, dict):
            return None
        reply_id = reply.get("id")
        if isinstance(reply_id, str) and reply_id:
            return reply_id, []
        return None
    if message_type in {"document", "image", "audio", "video"}:
        media = message.get(message_type) or {}
        if not isinstance(media, dict):
            return None
        media_id = media.get("id")
        if not isinstance(media_id, str) or not media_id:
            return None
        mime = media.get("mime_type") if isinstance(media.get("mime_type"), str) else "application/octet-stream"
        filename = media.get("filename") if isinstance(media.get("filename"), str) else None
        caption = media.get("caption") if isinstance(media.get("caption"), str) else ""
        attachment = {
            "id": media_id,
            "mimeType": mime,
            "source": "channel-media-id",
            "channelMediaId": media_id,
        }
        if filename:
            attachment["filename"] = filename
        text = caption or f"[{message_type}:{filename or media_id}]"
        return text, [attachment]
    return None


def _iter_inbound_turns(
    payload: Any,
) -> Iterator[tuple[str, str, str, str, list[dict[str, Any]]]]:
    """Yields `(phone_number_id, from_wa_id, message_id, text, attachments)`.

    Supports text, interactive replies, and document/image/audio/video.
    Other types (statuses, stickers, etc.) are skipped with ACK 200.
    """
    if not isinstance(payload, dict):
        return
    for entry in payload.get("entry") or []:
        if not isinstance(entry, dict):
            continue
        for change in entry.get("changes") or []:
            if not isinstance(change, dict):
                continue
            value = change.get("value")
            if not isinstance(value, dict):
                continue
            phone_number_id = (value.get("metadata") or {}).get("phone_number_id")
            if not isinstance(phone_number_id, str) or not phone_number_id:
                continue
            for message in value.get("messages") or []:
                if not isinstance(message, dict):
                    continue
                message_id = message.get("id")
                from_wa_id = message.get("from")
                if not isinstance(message_id, str) or not message_id:
                    continue
                if not isinstance(from_wa_id, str) or not from_wa_id:
                    continue
                extracted = _extract_inbound_turn(message)
                if extracted is None:
                    continue
                text, attachments = extracted
                yield phone_number_id, from_wa_id, message_id, text, attachments


def build_router(bundle: LoadedBundle) -> APIRouter:
    """Builds the webhook `APIRouter`, binding one `IdempotencyStore` for its lifetime."""
    router = APIRouter()
    store = IdempotencyStore(_state_db_path(bundle))

    @router.get(WEBHOOK_PATH, include_in_schema=False)
    def verify_webhook(request: Request) -> Response:
        """Meta's subscription handshake (spec: "WhatsApp Cloud API webhook verification")."""
        params = request.query_params
        mode = params.get("hub.mode")
        token = params.get("hub.verify_token") or ""
        challenge = params.get("hub.challenge") or ""
        expected_token = os.environ.get("WHATSAPP_VERIFY_TOKEN", "")
        if mode == "subscribe" and expected_token and hmac.compare_digest(token, expected_token):
            return PlainTextResponse(challenge, status_code=200)
        logger.warning("whatsapp webhook verification rejected: mode/token mismatch")
        return PlainTextResponse("Forbidden", status_code=403)

    @router.post(WEBHOOK_PATH, include_in_schema=False)
    async def receive_webhook(request: Request, background_tasks: BackgroundTasks) -> Response:
        """Signed inbound events (spec: "Signed inbound webhooks" / "Idempotent handling")."""
        raw_body = await request.body()
        signature_header = request.headers.get("x-hub-signature-256")
        app_secret = os.environ.get("WHATSAPP_APP_SECRET", "")
        signature_ok = verify_signature(
            secret=app_secret, payload=raw_body, signature_header=signature_header
        )
        if not signature_ok:
            logger.warning("whatsapp webhook rejected: invalid X-Hub-Signature-256")
            return PlainTextResponse("Invalid signature", status_code=401)

        try:
            payload = json.loads(raw_body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            # Signature already verified — body is genuinely from Meta but
            # malformed. ACK 200 anyway so Meta does not retry a payload
            # shape that will never parse; log for operator visibility.
            logger.warning("whatsapp webhook: signature valid but body is not valid JSON")
            return PlainTextResponse("OK", status_code=200)

        for phone_number_id, from_wa_id, message_id, text, attachments in _iter_inbound_turns(
            payload
        ):
            if not store.mark_processed(message_id):
                logger.info("whatsapp webhook: skipping duplicate message id")
                continue
            background_tasks.add_task(
                process_inbound_message,
                bundle=bundle,
                phone_number_id=phone_number_id,
                from_wa_id=from_wa_id,
                text=text,
                attachments=attachments or None,
            )
        return PlainTextResponse("OK", status_code=200)

    return router


def mount_whatsapp_routes(app: FastAPI, bundle: LoadedBundle) -> None:
    """`channels.ChannelRegistrar` for the `whatsapp` channel name.

    Called by `channels.mount_channels` only when the loaded bundle
    declares `whatsapp` in `manifest.channels`. Still a no-op unless
    `WHATSAPP_ENABLED` is also truthy (spec: "When WHATSAPP_ENABLED is
    true, the standalone service MUST expose ..." — implying it must NOT
    when false). When enabled, fails closed (raises, aborting the FastAPI
    lifespan the same way a bad bundle does in `server.py`) if any
    credential env var is missing, rather than silently mounting a webhook
    that can never verify or send.
    """
    if not is_enabled():
        return
    missing = [
        name for name in _REQUIRED_CREDENTIAL_ENV_NAMES if not os.environ.get(name, "").strip()
    ]
    if missing:
        raise RuntimeError(
            "WHATSAPP_ENABLED is true but missing required environment variable(s): "
            + ", ".join(missing)
        )
    app.include_router(build_router(bundle))
