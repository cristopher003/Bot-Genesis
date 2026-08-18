"""tests/test_nodes_tts.py — the `tts` node executor (design.md §4 table,
§4a-B: `model` is REQUIRED — no adapter-level default).
"""

from __future__ import annotations

import pytest
from fakes import FakeTtsAdapter
from flow_executor.adapters import AdapterRegistry
from flow_executor.compiler import ExecutionContext
from flow_executor.errors import ConfigValidationError, ProviderNotFoundError
from flow_executor.nodes import execute_tts
from flow_schema import FlowNode


def _ctx(*, adapters: AdapterRegistry) -> ExecutionContext:
    return ExecutionContext(
        flow_id="f1",
        version="0.1.0",
        schema_version="2026-01",
        session_id="sess-1",
        adapters=adapters,
        timeout_s=30.0,
        max_retries=1,
    )


def _state(current_text: str = "hola desde el bot") -> dict:
    return {
        "input_text": "",
        "input_audio": None,
        "variables": {},
        "session_id": "sess-1",
        "current_text": current_text,
        "audio": None,
        "node_traces": {},
        "failures": [],
    }


async def test_tts_synthesizes_current_text_and_writes_audio_leaving_text_untouched() -> None:
    fake = FakeTtsAdapter(response=b"fake-audio-bytes")
    node = FlowNode(
        id="n1",
        type="tts",
        config={"provider": "openai", "model": "tts-1", "voice": "alloy"},
        inputs=["text"],
        outputs=["audio"],
    )
    ctx = _ctx(adapters=AdapterRegistry(tts={"openai": fake}))

    update = await execute_tts(node=node, state=_state(), ctx=ctx)

    # `current_text` key MUST be absent from the update — a tts node must
    # not erase the running text for a downstream node (design.md §4 table).
    assert update == {"audio": b"fake-audio-bytes"}
    assert fake.calls == ["hola desde el bot"]


async def test_tts_requires_model_config_field_no_adapter_default() -> None:
    # TtsProviderConfig.model is REQUIRED (§4a-B) — omitting it must fail
    # coerce_config's Pydantic validation, non-retryably.
    node = FlowNode(
        id="n1",
        type="tts",
        config={"provider": "openai", "voice": "alloy"},  # no `model`
        outputs=["audio"],
    )
    ctx = _ctx(adapters=AdapterRegistry(tts={"openai": FakeTtsAdapter()}))

    with pytest.raises(ConfigValidationError) as exc_info:
        await execute_tts(node=node, state=_state(), ctx=ctx)
    assert exc_info.value.retryable is False


async def test_tts_unknown_provider_raises_provider_not_found_non_retryable() -> None:
    node = FlowNode(
        id="n1",
        type="tts",
        config={"provider": "does-not-exist", "model": "tts-1", "voice": "alloy"},
        outputs=["audio"],
    )
    ctx = _ctx(adapters=AdapterRegistry(tts={"openai": FakeTtsAdapter()}))

    with pytest.raises(ProviderNotFoundError) as exc_info:
        await execute_tts(node=node, state=_state(), ctx=ctx)
    assert exc_info.value.retryable is False
