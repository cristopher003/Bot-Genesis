"""tests/test_adapters.py — Protocol-conformance + arg-shaping tests for the
three openai-backed adapters (design.md §5, specs/provider-adapters), plus
MockTransport-driven content-type dispatch tests for the http_tool client.

No real API keys, no real network access anywhere in this module
(specs/provider-adapters "Full suite runs green with no provider
credentials").

Scope note: the GET-with-a-body coherence check (`method in {"GET"} and
body is not None -> reject`) is deliberately NOT tested here. design.md §5's
`HttpToolClient` Protocol note is explicit that "the method/body coherence
check has already run" by the time `.call()` is invoked — the check itself
lives in `nodes/http_tool.py` (design.md §4a-C), which is Phase 5 scope,
out of this batch. `HttpxToolClient.call()` only transports what it is
given. That case belongs in Phase 5's `tests/test_nodes_http_tool.py`
(task 5.8).
"""

from __future__ import annotations

import json
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest
from fakes import make_mock_transport
from flow_executor.adapters import (
    HttpToolClient,
    LlmAdapter,
    SttAdapter,
    TtsAdapter,
    resolve_secret,
    secret_overlay_scope,
)
from flow_executor.adapters.http_client import HttpxToolClient
from flow_executor.adapters.openai_llm import OpenAiLlmAdapter
from flow_executor.adapters.openai_stt import OpenAiSttAdapter
from flow_executor.adapters.openai_tts import OpenAiTtsAdapter
from flow_executor.errors import MissingSecretError
from provider_contracts import (
    HttpToolProviderConfig,
    LlmProviderConfig,
    SttProviderConfig,
    TtsProviderConfig,
)


def _fake_chat_completion(content: str | None):
    choice = MagicMock()
    choice.message.content = content
    completion = MagicMock()
    completion.choices = [choice]
    return completion


def _fake_transcription(text: str):
    response = MagicMock()
    response.text = text
    return response


def _fake_speech_response(data: bytes):
    response = MagicMock()
    response.aread = AsyncMock(return_value=data)
    return response


class _FakeAsyncOpenAiClient:
    """Stands in for `openai.AsyncOpenAI` — never constructs a real HTTP
    client, never touches the network. Records init kwargs so a test can
    assert on `base_url`/`api_key` if needed.
    """

    def __init__(self, **kwargs: object) -> None:
        self.init_kwargs = kwargs
        self.chat = MagicMock()
        self.chat.completions.create = AsyncMock(
            return_value=_fake_chat_completion("hello from fake")
        )
        self.audio = MagicMock()
        self.audio.transcriptions.create = AsyncMock(
            return_value=_fake_transcription("transcribed text")
        )
        self.audio.speech.create = AsyncMock(return_value=_fake_speech_response(b"audio-bytes"))


def _http_tool_config(**overrides: object) -> HttpToolProviderConfig:
    defaults: dict[str, object] = {
        "schemaVersion": "2026-01",
        "method": "POST",
        "url": "https://example.com/webhook",
    }
    defaults.update(overrides)
    return HttpToolProviderConfig(**defaults)


class TestProtocolConformance:
    """specs/provider-adapters: "Concrete adapter satisfies its Protocol"."""

    def test_openai_llm_adapter_satisfies_llm_adapter_protocol(self) -> None:
        assert isinstance(OpenAiLlmAdapter(), LlmAdapter)

    def test_openai_stt_adapter_satisfies_stt_adapter_protocol(self) -> None:
        assert isinstance(OpenAiSttAdapter(), SttAdapter)

    def test_openai_tts_adapter_satisfies_tts_adapter_protocol(self) -> None:
        assert isinstance(OpenAiTtsAdapter(), TtsAdapter)

    def test_httpx_tool_client_satisfies_http_tool_client_protocol(self) -> None:
        assert isinstance(HttpxToolClient(), HttpToolClient)


class TestResolveSecret:
    """specs/provider-adapters "Secret Resolution via Env-Var Name"."""

    def test_resolves_named_env_var(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setenv("MY_TEST_KEY", "super-secret-value")
        assert resolve_secret("MY_TEST_KEY", default="OPENAI_API_KEY") == "super-secret-value"

    def test_falls_back_to_default_name_when_field_unset(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setenv("OPENAI_API_KEY", "default-value")
        assert resolve_secret(None, default="OPENAI_API_KEY") == "default-value"

    def test_missing_env_var_raises_with_name_only_never_a_value(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.delenv("DEFINITELY_NOT_SET_ENV_VAR", raising=False)
        with pytest.raises(MissingSecretError) as exc_info:
            resolve_secret("DEFINITELY_NOT_SET_ENV_VAR", default="OPENAI_API_KEY")
        assert "DEFINITELY_NOT_SET_ENV_VAR" in str(exc_info.value)

    def test_overlay_wins_over_process_env(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setenv("OPENAI_API_KEY", "from-env")
        with secret_overlay_scope({"OPENAI_API_KEY": "from-vault"}):
            assert resolve_secret("OPENAI_API_KEY", default="OPENAI_API_KEY") == "from-vault"

    def test_overlay_cleared_after_scope(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setenv("OPENAI_API_KEY", "from-env")
        with secret_overlay_scope({"OPENAI_API_KEY": "from-vault"}):
            pass
        assert resolve_secret("OPENAI_API_KEY", default="OPENAI_API_KEY") == "from-env"


class TestOpenAiLlmAdapter:
    async def test_complete_forwards_model_messages_and_sampling_params(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setenv("OPENAI_API_KEY", "sk-fake")
        fake_client = _FakeAsyncOpenAiClient()
        monkeypatch.setattr(
            "flow_executor.adapters.openai_llm.AsyncOpenAI", lambda **kw: fake_client
        )
        config = LlmProviderConfig(
            schemaVersion="2026-01",
            provider="openai",
            model="gpt-4.1",
            temperature=0.5,
            maxTokens=100,
            topP=0.9,
        )
        messages = [{"role": "user", "content": "hola"}]

        result = await OpenAiLlmAdapter().complete(messages, config)

        assert result == "hello from fake"
        _, kwargs = fake_client.chat.completions.create.call_args
        assert kwargs["model"] == "gpt-4.1"
        assert kwargs["messages"] == messages
        assert kwargs["temperature"] == 0.5
        assert kwargs["max_tokens"] == 100
        assert kwargs["top_p"] == 0.9

    async def test_complete_returns_empty_string_when_content_is_none(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setenv("OPENAI_API_KEY", "sk-fake")
        fake_client = _FakeAsyncOpenAiClient()
        fake_client.chat.completions.create = AsyncMock(return_value=_fake_chat_completion(None))
        monkeypatch.setattr(
            "flow_executor.adapters.openai_llm.AsyncOpenAI", lambda **kw: fake_client
        )
        config = LlmProviderConfig(schemaVersion="2026-01", provider="openai", model="gpt-4.1")

        result = await OpenAiLlmAdapter().complete([{"role": "user", "content": "hi"}], config)
        assert result == ""

    async def test_complete_raises_missing_secret_error_when_api_key_env_var_unset(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.delenv("OPENAI_API_KEY", raising=False)
        config = LlmProviderConfig(schemaVersion="2026-01", provider="openai", model="gpt-4.1")
        with pytest.raises(MissingSecretError):
            await OpenAiLlmAdapter().complete([{"role": "user", "content": "hi"}], config)


class TestOpenAiSttAdapter:
    async def test_transcribe_falls_back_to_whisper_1_when_model_unset(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setenv("OPENAI_API_KEY", "sk-fake")
        fake_client = _FakeAsyncOpenAiClient()
        monkeypatch.setattr(
            "flow_executor.adapters.openai_stt.AsyncOpenAI", lambda **kw: fake_client
        )
        config = SttProviderConfig(schemaVersion="2026-01", provider="openai")

        result = await OpenAiSttAdapter().transcribe(b"raw-audio-bytes", config)

        assert result == "transcribed text"
        _, kwargs = fake_client.audio.transcriptions.create.call_args
        assert kwargs["model"] == "whisper-1"
        assert kwargs["file"] == ("audio.wav", b"raw-audio-bytes", "audio/wav")

    async def test_transcribe_uses_explicit_model_when_set(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setenv("OPENAI_API_KEY", "sk-fake")
        fake_client = _FakeAsyncOpenAiClient()
        monkeypatch.setattr(
            "flow_executor.adapters.openai_stt.AsyncOpenAI", lambda **kw: fake_client
        )
        config = SttProviderConfig(
            schemaVersion="2026-01", provider="openai", model="whisper-large-v3"
        )

        await OpenAiSttAdapter().transcribe(b"raw-audio-bytes", config)

        _, kwargs = fake_client.audio.transcriptions.create.call_args
        assert kwargs["model"] == "whisper-large-v3"


class TestOpenAiTtsAdapter:
    async def test_synthesize_forwards_required_model_and_reads_via_aread(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setenv("OPENAI_API_KEY", "sk-fake")
        fake_client = _FakeAsyncOpenAiClient()
        monkeypatch.setattr(
            "flow_executor.adapters.openai_tts.AsyncOpenAI", lambda **kw: fake_client
        )
        config = TtsProviderConfig(
            schemaVersion="2026-01", provider="openai", model="tts-1", voice="alloy"
        )

        result = await OpenAiTtsAdapter().synthesize("hola desde el bot", config)

        assert result == b"audio-bytes"
        _, kwargs = fake_client.audio.speech.create.call_args
        assert kwargs["model"] == "tts-1"
        assert kwargs["voice"] == "alloy"
        assert kwargs["input"] == "hola desde el bot"
        assert kwargs["response_format"] == "mp3"


class TestHttpxToolClientContentTypeDispatch:
    """specs/provider-adapters "HTTP Tool Adapter Behavior"."""

    async def test_dict_body_serialized_as_json_when_author_sets_no_content_type(self) -> None:
        captured: dict[str, object] = {}

        def handler(request: httpx.Request) -> httpx.Response:
            captured["content_type"] = request.headers.get("content-type", "")
            captured["body"] = json.loads(request.content)
            return httpx.Response(200, text="ok")

        client = HttpxToolClient(transport=make_mock_transport(handler))
        status, text = await client.call(
            _http_tool_config(method="POST"),
            url="https://example.com/webhook",
            headers={},
            body={"message": "hola"},
        )

        assert status == 200
        assert text == "ok"
        assert str(captured["content_type"]).startswith("application/json")
        assert captured["body"] == {"message": "hola"}

    async def test_str_body_sent_verbatim_as_text_plain(self) -> None:
        captured: dict[str, object] = {}

        def handler(request: httpx.Request) -> httpx.Response:
            captured["content_type"] = request.headers.get("content-type", "")
            captured["body"] = request.content.decode("utf-8")
            return httpx.Response(200, text="ok")

        client = HttpxToolClient(transport=make_mock_transport(handler))
        status, _ = await client.call(
            _http_tool_config(method="POST"),
            url="https://example.com/webhook",
            headers={},
            body="raw-payload",
        )

        assert status == 200
        assert captured["content_type"] == "text/plain; charset=utf-8"
        assert captured["body"] == "raw-payload"

    async def test_author_set_content_type_is_not_overridden(self) -> None:
        captured: dict[str, object] = {}

        def handler(request: httpx.Request) -> httpx.Response:
            captured["content_type"] = request.headers.get("content-type", "")
            captured["body"] = request.content.decode("utf-8")
            return httpx.Response(200, text="ok")

        client = HttpxToolClient(transport=make_mock_transport(handler))
        await client.call(
            _http_tool_config(method="POST"),
            url="https://example.com/webhook",
            headers={"content-type": "application/x-www-form-urlencoded"},
            body={"a": 1},
        )

        # Author's header wins verbatim; the dict body is still serialized
        # to JSON text ourselves (there is no other encoding we could
        # possibly apply), but the header is never silently overridden.
        assert captured["content_type"] == "application/x-www-form-urlencoded"
        assert json.loads(str(captured["body"])) == {"a": 1}

    async def test_no_body_sends_no_body(self) -> None:
        captured: dict[str, object] = {}

        def handler(request: httpx.Request) -> httpx.Response:
            captured["body"] = request.content
            return httpx.Response(200, text="ok")

        client = HttpxToolClient(transport=make_mock_transport(handler))
        status, _ = await client.call(
            _http_tool_config(method="GET"),
            url="https://example.com/webhook",
            headers={},
            body=None,
        )

        assert status == 200
        assert captured["body"] == b""

    async def test_non_2xx_status_is_returned_not_raised(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(500, text="server exploded")

        client = HttpxToolClient(transport=make_mock_transport(handler))
        status, text = await client.call(
            _http_tool_config(method="GET"),
            url="https://example.com/webhook",
            headers={},
            body=None,
        )

        assert status == 500
        assert text == "server exploded"
