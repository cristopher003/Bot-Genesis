"""flow_executor.adapters.openai_llm — AsyncOpenAI-backed LlmAdapter
(design.md §5)."""

from __future__ import annotations

from openai import AsyncOpenAI
from provider_contracts import LlmProviderConfig

from ._shared import DEFAULT_OPENAI_KEY_ENV_VAR, ChatMessage, resolve_secret


class OpenAiLlmAdapter:
    """Concrete `LlmAdapter` for the `openai` provider id. Satisfies the
    `LlmAdapter` Protocol (adapters/__init__.py) structurally — no explicit
    subclassing needed (`@runtime_checkable` Protocol).
    """

    async def complete(self, messages: list[ChatMessage], config: LlmProviderConfig) -> str:
        client = AsyncOpenAI(
            api_key=resolve_secret(config.apiKeyEnvVar, default=DEFAULT_OPENAI_KEY_ENV_VAR),
            base_url=str(config.baseUrl) if config.baseUrl else None,
        )
        # `stream` is deliberately NOT passed: LlmProviderConfig.stream is
        # accepted by the schema but not honored in v1 (documented, not
        # silently ignored) — token streaming is the .astream() seam.
        response = await client.chat.completions.create(
            model=config.model,
            messages=[dict(m) for m in messages],
            temperature=config.temperature,
            max_tokens=config.maxTokens,
            top_p=config.topP,
        )
        return response.choices[0].message.content or ""
