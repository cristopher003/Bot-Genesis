"""flow_executor.adapters — Protocol definitions + the AdapterRegistry DI
seam consumed by flow_executor.compiler / flow_executor.nodes (design.md
§5, specs/provider-adapters).

Protocols are `@runtime_checkable` so a concrete class never needs to
explicitly subclass them — structural typing only, matching this repo's DI
conventions (mirrors `ObservabilityHandle`'s
`init_observability(trace_exporter=...)` seam: one optional
constructor-ish argument production callers omit and tests supply).
"""

from __future__ import annotations

from collections.abc import Iterator, Mapping
from dataclasses import dataclass, field
from typing import Protocol, runtime_checkable

from provider_contracts import (
    HttpToolProviderConfig,
    LlmProviderConfig,
    SttProviderConfig,
    TtsProviderConfig,
)

from ._shared import (
    DEFAULT_OPENAI_KEY_ENV_VAR,
    ChatMessage,
    resolve_secret,
    secret_overlay_scope,
)
from .http_client import HttpxToolClient
from .http_types import HttpToolResponse
from .openai_llm import OpenAiLlmAdapter
from .openai_stt import OpenAiSttAdapter
from .openai_tts import OpenAiTtsAdapter

__all__ = [
    "DEFAULT_LLM_ADAPTERS",
    "DEFAULT_OPENAI_KEY_ENV_VAR",
    "DEFAULT_STT_ADAPTERS",
    "DEFAULT_TTS_ADAPTERS",
    "AdapterRegistry",
    "ChatMessage",
    "HttpToolClient",
    "HttpToolResponse",
    "HttpxToolClient",
    "LlmAdapter",
    "OpenAiCompatibleLlmMap",
    "OpenAiLlmAdapter",
    "OpenAiSttAdapter",
    "OpenAiTtsAdapter",
    "SttAdapter",
    "TtsAdapter",
    "resolve_secret",
    "secret_overlay_scope",
]


@runtime_checkable
class LlmAdapter(Protocol):
    async def complete(self, messages: list[ChatMessage], config: LlmProviderConfig) -> str: ...


@runtime_checkable
class SttAdapter(Protocol):
    async def transcribe(self, audio: bytes, config: SttProviderConfig) -> str: ...


@runtime_checkable
class TtsAdapter(Protocol):
    async def synthesize(self, text: str, config: TtsProviderConfig) -> bytes: ...


@runtime_checkable
class HttpToolClient(Protocol):
    async def call(
        self,
        config: HttpToolProviderConfig,
        *,
        url: str,
        headers: Mapping[str, str],
        body: object | None,
    ) -> tuple[int, str]: ...


class OpenAiCompatibleLlmMap(Mapping[str, LlmAdapter]):
    """Production LLM registry: any provider id uses OpenAI Chat Completions.

    Exact overrides (tests or future native adapters) win when present.
    A plain ``dict`` injected into ``AdapterRegistry(llm=...)`` stays
    fail-closed for missing keys — only this map provides the fallback.
    """

    def __init__(
        self,
        overrides: Mapping[str, LlmAdapter] | None = None,
        *,
        fallback: LlmAdapter | None = None,
    ) -> None:
        self._overrides = dict(overrides or {})
        self._fallback = fallback or OpenAiLlmAdapter()

    def __getitem__(self, key: str) -> LlmAdapter:
        if key in self._overrides:
            return self._overrides[key]
        return self._fallback

    def __iter__(self) -> Iterator[str]:
        return iter(self._overrides)

    def __len__(self) -> int:
        return len(self._overrides)

    def __contains__(self, key: object) -> bool:
        return isinstance(key, str)

    def get(self, key: str, default: LlmAdapter | None = None) -> LlmAdapter | None:  # type: ignore[override]
        if key in self._overrides:
            return self._overrides[key]
        if isinstance(key, str) and key:
            return self._fallback
        return default


#: Production default: any LLM provider string → OpenAiLlmAdapter (baseUrl/apiKeyEnvVar).
DEFAULT_LLM_ADAPTERS: OpenAiCompatibleLlmMap = OpenAiCompatibleLlmMap()
DEFAULT_STT_ADAPTERS: dict[str, SttAdapter] = {"openai": OpenAiSttAdapter()}
DEFAULT_TTS_ADAPTERS: dict[str, TtsAdapter] = {"openai": OpenAiTtsAdapter()}


@dataclass(frozen=True)
class AdapterRegistry:
    """The DI seam. Mirrors observability's
    `init_observability(trace_exporter=...)` pattern exactly: one
    optional-ish set of constructor arguments that production callers omit
    and tests supply.
    """

    llm: Mapping[str, LlmAdapter] = field(default_factory=lambda: DEFAULT_LLM_ADAPTERS)
    stt: Mapping[str, SttAdapter] = field(default_factory=lambda: dict(DEFAULT_STT_ADAPTERS))
    tts: Mapping[str, TtsAdapter] = field(default_factory=lambda: dict(DEFAULT_TTS_ADAPTERS))
    http: HttpToolClient = field(default_factory=lambda: HttpxToolClient())

    def resolve_llm(self, provider: str) -> LlmAdapter | None:
        """Resolve an LLM adapter for ``provider``.

        ``OpenAiCompatibleLlmMap`` returns the Chat Completions fallback for
        any non-empty provider. A plain ``dict`` (typical in tests) returns
        ``None`` when the key is absent.
        """
        if not provider:
            return None
        if isinstance(self.llm, OpenAiCompatibleLlmMap):
            return self.llm.get(provider)
        return self.llm.get(provider)
