"""HMAC-SHA256 verification for `X-Hub-Signature-256` (WhatsApp Cloud API webhooks).

Meta signs the RAW request body (bytes as sent over the wire, before any JSON
parsing) with the app secret. This module MUST be handed those exact bytes —
`await request.body()` in `router.py` — never a re-serialized dict, or a
byte-identical-but-differently-formatted payload would fail verification.
"""

from __future__ import annotations

import hashlib
import hmac

_SIGNATURE_PREFIX = "sha256="


def compute_signature(secret: str, payload: bytes) -> str:
    """Returns the `sha256=<hex>` value Meta would send for `payload` signed with `secret`."""
    digest = hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()
    return f"{_SIGNATURE_PREFIX}{digest}"


def verify_signature(*, secret: str, payload: bytes, signature_header: str | None) -> bool:
    """Constant-time verification of `X-Hub-Signature-256` against the raw body.

    Never raises — a missing/blank secret, missing header, wrong prefix, or
    tampered body all simply return False so callers can uniformly reject
    with 401 without a try/except at the call site (spec: "Invalid
    signatures MUST NOT trigger flow execution").
    """
    if not secret or not signature_header:
        return False
    if not signature_header.startswith(_SIGNATURE_PREFIX):
        return False
    expected = compute_signature(secret, payload)
    # hmac.compare_digest is constant-time for equal-length str/bytes inputs;
    # both sides here are plain str, which is what it's designed for.
    return hmac.compare_digest(expected, signature_header)
