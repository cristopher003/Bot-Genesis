"""flow_executor.adapters.openai_stt — AsyncOpenAI-backed SttAdapter
(design.md §5)."""

from __future__ import annotations

from openai import AsyncOpenAI
from provider_contracts import SttProviderConfig

from ._shared import DEFAULT_OPENAI_KEY_ENV_VAR, resolve_secret


class OpenAiSttAdapter:
    #: SttProviderConfig.model is OPTIONAL — the one deliberately-accepted
    #: asymmetry vs LLM/TTS (design.md §4a-B) — so a fallback constant is
    #: still needed here, unlike TTS's `OpenAiTtsAdapter`.
    DEFAULT_MODEL = "whisper-1"

    async def transcribe(self, audio: bytes, config: SttProviderConfig) -> str:
        client = AsyncOpenAI(
            api_key=resolve_secret(config.apiKeyEnvVar, default=DEFAULT_OPENAI_KEY_ENV_VAR)
        )
        # The SDK's `file` param accepts a (filename, bytes, content_type)
        # tuple directly — no temp file on disk, which matters for a
        # stateless runtime.
        response = await client.audio.transcriptions.create(
            model=config.model or self.DEFAULT_MODEL,
            file=("audio.wav", audio, "audio/wav"),
            language=config.language,
        )
        return response.text
