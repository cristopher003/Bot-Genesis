"""Background processing for one inbound WhatsApp turn."""

from __future__ import annotations

import logging
from typing import Any

from ..execution import run_bundle
from ..loader import LoadedBundle
from .graph_client import GraphApiError, send_channel_message, send_text_message

logger = logging.getLogger("standalone_runtime.whatsapp")

GENERIC_ERROR_REPLY_TEXT = (
    "Lo sentimos, ocurrió un error al procesar tu mensaje. Intenta de nuevo más tarde."
)


def build_session_id(phone_number_id: str, from_wa_id: str) -> str:
    """`whatsapp:<phone_number_id>:<from>` — stable per sender+business number."""
    return f"whatsapp:{phone_number_id}:{from_wa_id}"


def process_inbound_message(
    *,
    bundle: LoadedBundle,
    phone_number_id: str,
    from_wa_id: str,
    text: str,
    attachments: list[dict[str, Any]] | None = None,
) -> None:
    """Runs the bundle for one inbound turn and sends the reply."""
    session_id = build_session_id(phone_number_id, from_wa_id)
    try:
        result = run_bundle(
            bundle,
            input_text=text,
            session_id=session_id,
            input_attachments=attachments,
        )
    except Exception:
        logger.exception("whatsapp run_bundle failed for session %s", session_id)
        _reply_safely(to=from_wa_id, text=GENERIC_ERROR_REPLY_TEXT)
        return

    status_value = result.status.value if hasattr(result.status, "value") else result.status
    if status_value not in {"success", "waiting"}:
        _reply_safely(to=from_wa_id, text=GENERIC_ERROR_REPLY_TEXT)
        return

    messages: list[dict[str, Any]] = []
    if result.output is not None:
        raw_messages = getattr(result.output, "messages", None)
        if isinstance(raw_messages, list) and raw_messages:
            messages = [dict(m) if isinstance(m, dict) else m.model_dump() for m in raw_messages]  # type: ignore[union-attr]
        elif result.output.text:
            messages = [{"kind": "text", "body": result.output.text}]

    if not messages:
        _reply_safely(to=from_wa_id, text=GENERIC_ERROR_REPLY_TEXT)
        return

    for message in messages:
        try:
            if isinstance(message, dict):
                send_channel_message(to=from_wa_id, message=message)
            else:
                send_text_message(to=from_wa_id, text=str(message))
        except GraphApiError:
            logger.exception("whatsapp outbound send failed for recipient")
            return


def _reply_safely(*, to: str, text: str) -> None:
    try:
        send_text_message(to=to, text=text)
    except GraphApiError:
        logger.exception("whatsapp outbound send failed for recipient")
