"""flow_executor.adapters.openai_tts — AsyncOpenAI-backed TtsAdapter
(design.md §5)."""

from __future__ import annotations

from openai import AsyncOpenAI
from provider_contracts import TtsProviderConfig

from ._shared import DEFAULT_OPENAI_KEY_ENV_VAR, resolve_secret


class OpenAiTtsAdapter:
    # NO DEFAULT_MODEL constant, on purpose. TtsProviderConfig.model is a
    # REQUIRED schema field (design.md §4a-B) — it is never None, so there
    # is nothing to fall back to. A default here would silently re-make a
    # billing-relevant choice that the schema change exists to put in the
    # bot author's hands.

    async def synthesize(self, text: str, config: TtsProviderConfig) -> bytes:
        client = AsyncOpenAI(
            api_key=resolve_secret(config.apiKeyEnvVar, default=DEFAULT_OPENAI_KEY_ENV_VAR)
        )
        # NOT `config.format.value if config.format else "mp3"` — verified
        # empirically at apply time that this crashes. Pydantic v2 does NOT
        # validate field DEFAULTS unless `validate_default=True` is set
        # (provider-contracts' generated models don't set it), so a
        # `format`-less config leaves `config.format` as the raw default
        # STRING `"mp3"` (never coerced into the `Format` enum), while an
        # EXPLICITLY-passed value genuinely is a `Format` member. `.value`
        # only exists on the latter. `getattr(..., "value", ...)` handles
        # both shapes uniformly without importing the generated `Format`
        # enum just to `isinstance`-check it.
        response_format = getattr(config.format, "value", config.format) or "mp3"
        response = await client.audio.speech.create(
            model=config.model,
            voice=config.voice,
            input=text,
            response_format=response_format,
            speed=config.speakingRate,
        )
        # Verified against the pinned SDK (openai>=2.0,<3, installed 2.29.0
        # at apply time): the binary response wrapper
        # (HttpxBinaryResponseContent) exposes `.aread()` on the async
        # client — confirmed by reading the installed SDK's source directly
        # during apply, not assumed from the design snippet.
        return await response.aread()
