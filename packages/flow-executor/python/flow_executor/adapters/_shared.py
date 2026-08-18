"""flow_executor.adapters._shared — internal helpers shared by every
concrete adapter module (openai_llm/openai_stt/openai_tts) AND re-exported
from adapters/__init__.py as this package's public surface.

Split into its own leaf module (rather than living directly inside
`adapters/__init__.py`, as design.md §5 sketches it) purely to avoid a
circular import: `__init__.py` imports the CONCRETE adapter classes
(OpenAiLlmAdapter, etc.) to build the DEFAULT_*_ADAPTERS registries, and
those concrete modules need `resolve_secret`/`ChatMessage` too — a
submodule importing back from the package `__init__.py` that is still
mid-import is fragile. Pure internal reorganization: the public names
(`adapters.resolve_secret`, `adapters.ChatMessage`,
`adapters.DEFAULT_OPENAI_KEY_ENV_VAR`) are unchanged; see this batch's
apply-progress for the note.
"""

from __future__ import annotations

import os
from contextlib import contextmanager
from contextvars import ContextVar, Token
from collections.abc import Iterator, Mapping
from typing import Literal, TypedDict

from ..errors import MissingSecretError

#: ADR-0009: `apiKeyEnvVar` is OPTIONAL on every LLM/STT/TTS provider
#: schema, so a default env-var NAME (never a value) is required for the
#: config to be usable at all when the author omits it.
DEFAULT_OPENAI_KEY_ENV_VAR = "OPENAI_API_KEY"

_secret_overlay: ContextVar[Mapping[str, str] | None] = ContextVar(
    "flow_executor_secret_overlay", default=None
)


class ChatMessage(TypedDict):
    role: Literal["system", "user", "assistant"]
    content: str


def set_secret_overlay(overlay: Mapping[str, str] | None) -> Token[Mapping[str, str] | None]:
    """Install a request-scoped secret map (playground vault hop)."""
    return _secret_overlay.set(overlay)


def reset_secret_overlay(token: Token[Mapping[str, str] | None]) -> None:
    _secret_overlay.reset(token)


@contextmanager
def secret_overlay_scope(overlay: Mapping[str, str] | None) -> Iterator[None]:
    """Bind overlay for the duration of a `/run` (cleared in finally)."""
    token = set_secret_overlay(overlay if overlay else None)
    try:
        yield
    finally:
        reset_secret_overlay(token)


def resolve_secret(env_var_name: str | None, *, default: str) -> str:
    """Resolves an env-var NAME (from an already schema-validated config
    field) to its runtime value.

    Order: request-scoped secret overlay (org vault / playground), then
    `os.environ`. Raises with the NAME on failure. The value is never
    returned into a log, a span attribute, an ExecutionResult, or an
    exception message — the only string that can ever escape here is the
    variable's name, which is public by construction (ADR-0009: it ships
    in `manifest.requiredEnv`, never the secret value).
    """
    name = env_var_name or default
    overlay = _secret_overlay.get()
    if overlay is not None and name in overlay:
        return overlay[name]
    try:
        return os.environ[name]
    except KeyError:
        raise MissingSecretError(f"environment variable {name!r} is not set") from None
