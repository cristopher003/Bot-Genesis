"""tests/test_policies.py — the flow-global timeout + retry policy wrapper
that `_make_node_fn` (compiler.py) applies to every node dispatch, NOT
LangGraph's native `RetryPolicy` (design.md's "Policies are enforced by our
own wrapper" decision). specs/flow-execution: "Flow-Global Timeout and
Retry Policy".

These tests exercise the wrapper directly against `compile_flow()` +
`.ainvoke()`, registering a small locally-defined node function (NOT the
real `nodes/llm.py`, which was introduced in Phase 5, AFTER this file was
first written in Phase 3) that simply calls the injected fake adapter.
This isolates exactly what this suite owns: the retry/timeout
composition, not any node-executor logic.

**Batch 3 fix**: since Phase 5 populated `NODE_EXECUTORS["llm"]` with the
REAL `execute_llm`, the original `compiler.NODE_EXECUTORS.pop("llm", None)`
cleanup (correct back when the dict started empty in Phase 3) became a
real bug — `NODE_EXECUTORS` is imported from `flow_executor.nodes` and is
the SAME dict object everywhere, so `.pop("llm", None)` PERMANENTLY
deletes the real entry for the rest of the pytest session rather than
restoring it, breaking any later test in the same session that executes
an `llm` node. `_override_node_executor` below saves the previous value
(the real one) and restores IT specifically, rather than assuming "absent"
is the correct prior state.
"""

from __future__ import annotations

import time
from collections.abc import Iterator
from contextlib import contextmanager

import pytest
from fakes import FakeLlmAdapter
from flow_executor import compiler
from flow_executor.adapters import AdapterRegistry
from flow_executor.compiler import ExecutionContext, compile_flow
from flow_executor.errors import NodeExecutionError
from flow_schema import FlowIr


@contextmanager
def _override_node_executor(node_type: str, fn: object) -> Iterator[None]:
    """Temporarily replaces `compiler.NODE_EXECUTORS[node_type]` with `fn`,
    restoring whatever was there before (the REAL executor, for any of the
    6 known kinds) rather than deleting the key — see this module's
    docstring for the bug this fixes.
    """
    previous = compiler.NODE_EXECUTORS.get(node_type)
    compiler.NODE_EXECUTORS[node_type] = fn
    try:
        yield
    finally:
        if previous is None:
            compiler.NODE_EXECUTORS.pop(node_type, None)
        else:
            compiler.NODE_EXECUTORS[node_type] = previous


def _llm_flow_ir() -> FlowIr:
    return FlowIr(
        schemaVersion="2026-01",
        flowId="policy-test-flow",
        version="0.1.0",
        nodes=[{"id": "n1", "type": "llm", "config": {}, "inputs": [], "outputs": ["text"]}],
        edges=[],
    )


async def _llm_node_fn(*, node: object, state: dict, ctx: ExecutionContext) -> dict:
    """Stands in for Phase 5's real `nodes/llm.py` — calls the injected
    fake LLM adapter directly, exercising ONLY the retry/timeout wrapper
    this batch owns (compiler._make_node_fn).
    """
    adapter = ctx.adapters.llm["openai"]
    text = await adapter.complete([{"role": "user", "content": state["current_text"]}], config=None)
    return {"current_text": text}


def _initial_state() -> dict:
    return {
        "input_text": "hola",
        "input_audio": None,
        "variables": {},
        "session_id": "sess-1",
        "current_text": "hola",
        "outbound_messages": [],
        "audio": None,
        "node_traces": {},
        "failures": [],
    }


def _ctx(*, adapters: AdapterRegistry, timeout_s: float, max_retries: int) -> ExecutionContext:
    return ExecutionContext(
        flow_id="policy-test-flow",
        version="0.1.0",
        schema_version="2026-01",
        session_id="sess-1",
        adapters=adapters,
        timeout_s=timeout_s,
        max_retries=max_retries,
    )


async def test_max_retries_produces_exactly_n_plus_one_invocations() -> None:
    fake = FakeLlmAdapter(fail_with=RuntimeError("provider exploded"))
    flow_ir = _llm_flow_ir()
    ctx = _ctx(adapters=AdapterRegistry(llm={"openai": fake}), timeout_s=5.0, max_retries=2)

    with _override_node_executor("llm", _llm_node_fn):
        compiled = compile_flow(flow_ir, ctx)
        with pytest.raises(NodeExecutionError):
            await compiled.ainvoke(_initial_state(), config={"recursion_limit": 2})

    assert len(fake.calls) == 3  # 1 initial + 2 retries — the spec's requirement
    assert [t["attempts"] for t in ctx.traces if t["node_type"] == "llm"] == [3]
    assert ctx.traces[0]["status"] == "error"


async def test_timeout_trips_and_does_not_wait_for_the_slow_adapter() -> None:
    fake = FakeLlmAdapter(delay_s=5.0)
    flow_ir = _llm_flow_ir()
    ctx = _ctx(adapters=AdapterRegistry(llm={"openai": fake}), timeout_s=0.05, max_retries=0)

    started = time.perf_counter()
    with _override_node_executor("llm", _llm_node_fn):
        compiled = compile_flow(flow_ir, ctx)
        with pytest.raises(NodeExecutionError):
            await compiled.ainvoke(_initial_state(), config={"recursion_limit": 2})

    assert len(fake.calls) == 1  # maxRetries=0 -> exactly 1 attempt
    assert time.perf_counter() - started < 1.0  # cancelled at ~50ms, not 5s


async def test_retryable_failure_followed_by_success_recovers() -> None:
    """A node that fails once then succeeds should end in "success" with
    attempts == 2 — proves the loop does not just count failures, it
    actually resumes normal success-path bookkeeping after a retry.
    """

    class _FlakyOnceLlmAdapter:
        def __init__(self) -> None:
            self.calls = 0

        async def complete(self, messages: list, config: object) -> str:
            self.calls += 1
            if self.calls == 1:
                raise RuntimeError("transient failure")
            return "recovered"

    fake = _FlakyOnceLlmAdapter()
    flow_ir = _llm_flow_ir()
    ctx = _ctx(adapters=AdapterRegistry(llm={"openai": fake}), timeout_s=5.0, max_retries=1)

    with _override_node_executor("llm", _llm_node_fn):
        compiled = compile_flow(flow_ir, ctx)
        final_state = await compiled.ainvoke(_initial_state(), config={"recursion_limit": 2})

    assert fake.calls == 2
    assert final_state["current_text"] == "recovered"
    assert [t["attempts"] for t in ctx.traces if t["node_type"] == "llm"] == [2]
    assert ctx.traces[0]["status"] == "success"
