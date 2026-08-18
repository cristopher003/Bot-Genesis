"""provider_contracts — canonical JSON Schema (draft 2020-12) contracts for
LLM / STT / TTS / HTTP-tool provider configuration, plus generated Pydantic
v2 models and jsonschema runtime validators.

Consumers: apps/runtime-api, apps/standalone-runtime (uv workspace path dep).
TS mirror: @bot-genesis/provider-contracts — see ../../src/index.ts for the
equivalent TypeScript surface.
"""

from __future__ import annotations

from .generated.models import (
    HttpToolProviderConfig,
    LlmProviderConfig,
    SttProviderConfig,
    TtsProviderConfig,
)
from .schemas import SCHEMA_VERSION
from .validators import (
    ValidationResult,
    validate_http_tool_provider_config,
    validate_llm_provider_config,
    validate_stt_provider_config,
    validate_tts_provider_config,
)

__all__ = [
    "SCHEMA_VERSION",
    "HttpToolProviderConfig",
    "LlmProviderConfig",
    "SttProviderConfig",
    "TtsProviderConfig",
    "ValidationResult",
    "validate_http_tool_provider_config",
    "validate_llm_provider_config",
    "validate_stt_provider_config",
    "validate_tts_provider_config",
]
