"""tests/test_nodes_stt.py — the `stt` node executor (design.md §4 table,
specs/flow-execution "STT/TTS nodes are unit-testable without audio
transport").
"""

from __future__ import annotations

import pytest
from fakes import FakeSttAdapter
from flow_executor.adapters import AdapterRegistry
from flow_executor.compiler import ExecutionContext
from flow_executor.errors import ConfigValidationError, ProviderNotFoundError
from flow_executor.nodes import execute_stt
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


def _state(*, input_audio: bytes | None) -> dict:
    return {
        "input_text": "",
        "input_audio": input_audio,
        "variables": {},
        "session_id": "sess-1",
        "current_text": "",
        "audio": None,
        "node_traces": {},
        "failures": [],
    }


async def test_stt_transcribes_input_audio_via_fake_adapter_no_http_required() -> None:
    fake = FakeSttAdapter(response="transcribed hola")
    node = FlowNode(id="n1", type="stt", config={"provider": "openai"}, outputs=["text"])
    ctx = _ctx(adapters=AdapterRegistry(stt={"openai": fake}))

    update = await execute_stt(node=node, state=_state(input_audio=b"fake-wav-bytes"), ctx=ctx)

    assert update == {"current_text": "transcribed hola"}
    assert fake.calls == [b"fake-wav-bytes"]


async def test_stt_raises_non_retryable_when_input_audio_is_none() -> None:
    node = FlowNode(id="n1", type="stt", config={"provider": "openai"}, outputs=["text"])
    ctx = _ctx(adapters=AdapterRegistry(stt={"openai": FakeSttAdapter()}))

    with pytest.raises(ConfigValidationError) as exc_info:
        await execute_stt(node=node, state=_state(input_audio=None), ctx=ctx)
    assert exc_info.value.retryable is False


async def test_stt_unknown_provider_raises_provider_not_found_non_retryable() -> None:
    node = FlowNode(id="n1", type="stt", config={"provider": "does-not-exist"}, outputs=["text"])
    ctx = _ctx(adapters=AdapterRegistry(stt={"openai": FakeSttAdapter()}))

    with pytest.raises(ProviderNotFoundError) as exc_info:
        await execute_stt(node=node, state=_state(input_audio=b"x"), ctx=ctx)
    assert exc_info.value.retryable is False
