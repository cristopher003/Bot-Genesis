"""pytest — standalone_runtime.whatsapp.signature: X-Hub-Signature-256 HMAC verify.

whatsapp-channel spec, "Signed inbound webhooks": verification MUST run
against the RAW request body with WHATSAPP_APP_SECRET, constant-time, and
MUST reject (never raise) on any malformed input.
"""

from __future__ import annotations

from standalone_runtime.whatsapp.signature import compute_signature, verify_signature

SECRET = "test-app-secret"
BODY = b'{"object":"whatsapp_business_account","entry":[]}'


def test_compute_signature_has_sha256_prefix_and_is_deterministic() -> None:
    signature = compute_signature(SECRET, BODY)
    assert signature.startswith("sha256=")
    assert signature == compute_signature(SECRET, BODY)


def test_verify_accepts_a_correctly_signed_body() -> None:
    signature = compute_signature(SECRET, BODY)
    assert verify_signature(secret=SECRET, payload=BODY, signature_header=signature) is True


def test_verify_rejects_a_tampered_body() -> None:
    signature = compute_signature(SECRET, BODY)
    tampered = BODY + b"x"
    assert verify_signature(secret=SECRET, payload=tampered, signature_header=signature) is False


def test_verify_rejects_wrong_secret() -> None:
    signature = compute_signature("a-different-secret", BODY)
    assert verify_signature(secret=SECRET, payload=BODY, signature_header=signature) is False


def test_verify_rejects_missing_header() -> None:
    assert verify_signature(secret=SECRET, payload=BODY, signature_header=None) is False
    assert verify_signature(secret=SECRET, payload=BODY, signature_header="") is False


def test_verify_rejects_missing_secret() -> None:
    signature = compute_signature(SECRET, BODY)
    assert verify_signature(secret="", payload=BODY, signature_header=signature) is False


def test_verify_rejects_header_without_sha256_prefix() -> None:
    digest = compute_signature(SECRET, BODY).removeprefix("sha256=")
    assert verify_signature(secret=SECRET, payload=BODY, signature_header=digest) is False
    assert verify_signature(secret=SECRET, payload=BODY, signature_header=f"sha1={digest}") is False
