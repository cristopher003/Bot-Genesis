"""pytest suite for provider_contracts: gate validators + Pydantic parse
round-trip, mirroring the Vitest suite in ../test/validators.test.ts against
the exact same schemas/*.json documents.
"""

from __future__ import annotations

from provider_contracts import (
    SCHEMA_VERSION,
    HttpToolProviderConfig,
    LlmProviderConfig,
    SttProviderConfig,
    TtsProviderConfig,
    validate_http_tool_provider_config,
    validate_llm_provider_config,
    validate_stt_provider_config,
    validate_tts_provider_config,
)

VALID_LLM = {
    "schemaVersion": "2026-01",
    "provider": "openai",
    "model": "gpt-4.1",
}

VALID_TTS = {
    "schemaVersion": "2026-01",
    "provider": "elevenlabs",
    "model": "eleven_multilingual_v2",
    "voice": "rachel",
}

VALID_HTTP_TOOL = {
    "schemaVersion": "2026-01",
    "method": "POST",
    "url": "https://api.example.com/webhook",
}


def test_schema_version_const() -> None:
    assert SCHEMA_VERSION == "2026-01"


class TestLlmProviderConfig:
    def test_accepts_valid_config(self) -> None:
        result = validate_llm_provider_config(VALID_LLM)
        assert result.valid is True
        assert result.errors == []

    def test_pydantic_round_trip(self) -> None:
        gate = validate_llm_provider_config(VALID_LLM)
        assert gate.valid is True
        model = LlmProviderConfig.model_validate(gate.data)
        assert model.provider == "openai"
        assert model.model == "gpt-4.1"

    def test_rejects_missing_model(self) -> None:
        broken = {k: v for k, v in VALID_LLM.items() if k != "model"}
        result = validate_llm_provider_config(broken)
        assert result.valid is False
        assert any("model" in e for e in result.errors)

    def test_rejects_temperature_out_of_range(self) -> None:
        result = validate_llm_provider_config({**VALID_LLM, "temperature": 5})
        assert result.valid is False

    def test_accepts_system_prompt(self) -> None:
        result = validate_llm_provider_config(
            {**VALID_LLM, "systemPrompt": "You are a helpful assistant."}
        )
        assert result.valid is True

    def test_accepts_missing_system_prompt(self) -> None:
        # systemPrompt is OPTIONAL — omitting it must remain a valid config.
        result = validate_llm_provider_config(VALID_LLM)
        assert result.valid is True
        assert "systemPrompt" not in result.data


class TestSttProviderConfig:
    def test_accepts_minimal_config(self) -> None:
        result = validate_stt_provider_config({"schemaVersion": "2026-01", "provider": "deepgram"})
        assert result.valid is True

    def test_pydantic_round_trip(self) -> None:
        gate = validate_stt_provider_config(
            {"schemaVersion": "2026-01", "provider": "openai", "language": "es-EC"}
        )
        assert gate.valid is True
        model = SttProviderConfig.model_validate(gate.data)
        assert model.provider == "openai"

    def test_rejects_sample_rate_below_minimum(self) -> None:
        result = validate_stt_provider_config(
            {"schemaVersion": "2026-01", "provider": "deepgram", "sampleRateHz": 100}
        )
        assert result.valid is False


class TestTtsProviderConfig:
    def test_accepts_valid_config(self) -> None:
        result = validate_tts_provider_config(VALID_TTS)
        assert result.valid is True

    def test_pydantic_round_trip(self) -> None:
        gate = validate_tts_provider_config(VALID_TTS)
        assert gate.valid is True
        model = TtsProviderConfig.model_validate(gate.data)
        assert model.voice == "rachel"

    def test_rejects_invalid_format_enum(self) -> None:
        # `model` is included so the ONLY schema violation left is the
        # invalid `format` enum value — without it, this test would pass
        # for the wrong reason now that `model` is REQUIRED (§4a-B).
        result = validate_tts_provider_config({**VALID_TTS, "format": "flac"})
        assert result.valid is False

    def test_rejects_missing_model(self) -> None:
        # model is now REQUIRED (§4a-B, breaking-if-used). Ajv/jsonschema on
        # the TS side reports `missingProperty === "model"`; jsonschema's
        # Python error message includes the same property name.
        broken = {k: v for k, v in VALID_TTS.items() if k != "model"}
        result = validate_tts_provider_config(broken)
        assert result.valid is False
        assert any("model" in e for e in result.errors)


class TestHttpToolProviderConfig:
    def test_accepts_valid_config(self) -> None:
        result = validate_http_tool_provider_config(VALID_HTTP_TOOL)
        assert result.valid is True

    def test_pydantic_round_trip(self) -> None:
        gate = validate_http_tool_provider_config(VALID_HTTP_TOOL)
        assert gate.valid is True
        model = HttpToolProviderConfig.model_validate(gate.data)
        assert str(model.url) == VALID_HTTP_TOOL["url"]

    def test_rejects_invalid_method(self) -> None:
        result = validate_http_tool_provider_config({**VALID_HTTP_TOOL, "method": "TRACE"})
        assert result.valid is False

    def test_rejects_malformed_url(self) -> None:
        result = validate_http_tool_provider_config({**VALID_HTTP_TOOL, "url": "not-a-url"})
        assert result.valid is False

    def test_accepts_object_body(self) -> None:
        result = validate_http_tool_provider_config(
            {**VALID_HTTP_TOOL, "body": {"message": "{{text}}"}}
        )
        assert result.valid is True

    def test_accepts_string_body(self) -> None:
        result = validate_http_tool_provider_config(
            {**VALID_HTTP_TOOL, "body": "raw text body {{text}}"}
        )
        assert result.valid is True

    def test_accepts_null_body(self) -> None:
        result = validate_http_tool_provider_config({**VALID_HTTP_TOOL, "body": None})
        assert result.valid is True
