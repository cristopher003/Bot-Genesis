"""tests/test_nodes_llm.py — the `llm` node executor (design.md §4a-A,
specs/flow-execution "Node-Type Dispatch"; specs/provider-adapters).
"""

from __future__ import annotations

import pytest
from fakes import FakeLlmAdapter
from flow_executor.adapters import AdapterRegistry
from flow_executor.compiler import ExecutionContext
from flow_executor.errors import ProviderNotFoundError
from flow_executor.nodes import execute_llm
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


def _state(current_text: str = "hola") -> dict:
    return {
        "input_text": current_text,
        "input_audio": None,
        "variables": {},
        "session_id": "sess-1",
        "current_text": current_text,
        "audio": None,
        "node_traces": {},
        "failures": [],
    }


async def test_llm_assembles_system_and_user_messages_when_system_prompt_set() -> None:
    fake = FakeLlmAdapter(response="hola desde el bot")
    node = FlowNode(
        id="n1",
        type="llm",
        config={"provider": "openai", "model": "gpt-4.1", "systemPrompt": "Be nice"},
        inputs=["text"],
        outputs=["response"],
    )
    ctx = _ctx(adapters=AdapterRegistry(llm={"openai": fake}))

    update = await execute_llm(node=node, state=_state(), ctx=ctx)

    assert update == {"current_text": "hola desde el bot"}
    assert fake.calls == [
        [
            {"role": "system", "content": "Be nice"},
            {"role": "user", "content": "hola"},
        ]
    ]


async def test_llm_system_prompt_substitutes_safe_placeholders() -> None:
    """llm-provider.schema.json's systemPrompt description: safe
    `{{input}}`/`{{text}}`/`{{variables.name}}`/legacy `{{name}}`
    references are substituted as TEXT ONLY via the same `templating`
    module `http_tool` uses."""
    fake = FakeLlmAdapter(response="ok")
    node = FlowNode(
        id="n1",
        type="llm",
        config={
            "provider": "openai",
            "model": "gpt-4.1",
            "systemPrompt": "You are {{botName}}, helping with {{variables.topic}}.",
        },
        inputs=["text"],
        outputs=["response"],
    )
    ctx = _ctx(adapters=AdapterRegistry(llm={"openai": fake}))
    state = _state()
    state["variables"] = {"botName": "Ada", "topic": "billing"}

    await execute_llm(node=node, state=state, ctx=ctx)

    assert fake.calls == [
        [
            {"role": "system", "content": "You are Ada, helping with billing."},
            {"role": "user", "content": "hola"},
        ]
    ]


async def test_llm_system_prompt_unresolved_placeholder_raises_non_retryably() -> None:
    from flow_executor.errors import UnresolvedVariableError

    fake = FakeLlmAdapter(response="ok")
    node = FlowNode(
        id="n1",
        type="llm",
        config={
            "provider": "openai",
            "model": "gpt-4.1",
            "systemPrompt": "Missing: {{doesNotExist}}",
        },
        outputs=["response"],
    )
    ctx = _ctx(adapters=AdapterRegistry(llm={"openai": fake}))

    with pytest.raises(UnresolvedVariableError) as exc_info:
        await execute_llm(node=node, state=_state(), ctx=ctx)
    assert exc_info.value.retryable is False
    assert fake.calls == []  # never reaches the adapter call


async def test_llm_omits_system_message_when_system_prompt_unset() -> None:
    fake = FakeLlmAdapter(response="ok")
    node = FlowNode(
        id="n1",
        type="llm",
        config={"provider": "openai", "model": "gpt-4.1"},
        inputs=["text"],
        outputs=["response"],
    )
    ctx = _ctx(adapters=AdapterRegistry(llm={"openai": fake}))

    await execute_llm(node=node, state=_state(), ctx=ctx)

    assert fake.calls == [[{"role": "user", "content": "hola"}]]


async def test_llm_unknown_provider_raises_provider_not_found_on_strict_dict() -> None:
    """Injected plain dict stays fail-closed (test seam)."""
    node = FlowNode(
        id="n1",
        type="llm",
        config={"provider": "unknown-provider", "model": "x"},
        inputs=["text"],
        outputs=["response"],
    )
    ctx = _ctx(adapters=AdapterRegistry(llm={"openai": FakeLlmAdapter()}))

    with pytest.raises(ProviderNotFoundError) as exc_info:
        await execute_llm(node=node, state=_state(), ctx=ctx)
    assert exc_info.value.retryable is False


@pytest.mark.parametrize("provider", ["openrouter", "groq", "ollama", "custom-x"])
async def test_llm_arbitrary_provider_uses_default_openai_compatible_map(provider: str) -> None:
    from flow_executor.adapters import OpenAiCompatibleLlmMap

    fake = FakeLlmAdapter(response="ok")
    node = FlowNode(
        id="n1",
        type="llm",
        config={"provider": provider, "model": "some-model"},
        inputs=["text"],
        outputs=["response"],
    )
    ctx = _ctx(adapters=AdapterRegistry(llm=OpenAiCompatibleLlmMap(overrides={provider: fake})))

    update = await execute_llm(node=node, state=_state(), ctx=ctx)

    assert update == {"current_text": "ok"}
    assert fake.calls == [[{"role": "user", "content": "hola"}]]


async def test_default_registry_resolves_any_provider_without_not_found() -> None:
    from flow_executor.adapters import AdapterRegistry, OpenAiLlmAdapter

    registry = AdapterRegistry()
    adapter = registry.resolve_llm("openrouter")
    assert adapter is not None
    assert isinstance(adapter, OpenAiLlmAdapter)
    assert registry.resolve_llm("totally-custom") is adapter


async def test_llm_adapter_failure_propagates_as_the_adapters_own_exception() -> None:
    # The node executor itself does not swallow adapter errors — it is
    # compiler._make_node_fn's policy wrapper (Phase 3) that catches and
    # maps them into ExecutionResult(status="error", ...). This test
    # asserts the node-level contract only.
    fake = FakeLlmAdapter(fail_with=RuntimeError("provider exploded"))
    node = FlowNode(
        id="n1", type="llm", config={"provider": "openai", "model": "x"}, outputs=["response"]
    )
    ctx = _ctx(adapters=AdapterRegistry(llm={"openai": fake}))

    with pytest.raises(RuntimeError, match="provider exploded"):
        await execute_llm(node=node, state=_state(), ctx=ctx)
