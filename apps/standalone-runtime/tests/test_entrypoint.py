"""pytest smoke test — standalone-runtime's entrypoint imports cleanly and
genuinely EXECUTES a `FlowIr` for real via `flow_executor.execute()`
(Phase 7, task 7.5).

Replaces the stub-era `NotImplementedError` assertion (see
apply-progress.md Batch 3, Deviation 4: this test was failing for the
RIGHT reason — `flow_executor.execute()` no longer raises unconditionally,
it genuinely executes). `run_standalone()` now succeeds for a real
`chat_input -> chat_output` flow — no LLM, no adapter, no API key needed,
mirroring flow-executor's own regression-guard test
(`TestRegressionGuardRealExecutionReplacesTheStub` in
`packages/flow-executor/tests/test_executor.py`).

Per proposal.md's Success Criteria, `apps/standalone-runtime` has ZERO
source-file diffs in this batch. Confirmed by reading `entrypoint.py`
before writing this file, not assumed: `run_standalone()` already
delegated directly to `flow_executor.execute(flow_ir)` — a plain
positional call with no stub-specific catch — which is exactly what lets
it inherit the real engine for free (ADR-0002). It needed no change at
all.
"""

from __future__ import annotations

from flow_schema import FlowIr
from standalone_runtime import run_standalone
from standalone_runtime.entrypoint import run_standalone as run_standalone_direct


def _chat_only_flow_ir() -> FlowIr:
    """Minimal `chat_input -> chat_output` flow — no LLM, no adapter, no
    API key. Proves the engine genuinely runs without depending on
    anything this scaffolding-era smoke test cannot provide.
    """
    return FlowIr(
        schemaVersion="2026-01",
        flowId="bot-standalone-test",
        version="0.1.0",
        nodes=[
            {"id": "in", "type": "chat_input", "config": {}},
            {"id": "out", "type": "chat_output", "config": {}},
        ],
        edges=[{"from": {"node": "in", "port": "text"}, "to": {"node": "out", "port": "text"}}],
    )


def test_entrypoint_imports_cleanly_and_exposes_run_standalone() -> None:
    assert callable(run_standalone)
    assert run_standalone is run_standalone_direct


def test_run_standalone_executes_a_real_flow_instead_of_raising_not_implemented() -> None:
    # THE regression guard this batch exists to fix: run_standalone() used
    # to raise NotImplementedError unconditionally for ANY FlowIr. It must
    # now genuinely execute — run_standalone()'s own contract (annotated
    # `-> None`, discards the ExecutionResult) is unchanged, so a
    # successful run simply returns None rather than raising.
    assert run_standalone(_chat_only_flow_ir()) is None
