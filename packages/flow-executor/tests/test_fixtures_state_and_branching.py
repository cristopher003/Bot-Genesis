"""tests/test_fixtures_state_and_branching.py — runtime determinism gate for
the SHARED checked-in flow.ir fixtures under
`packages/flow-schema/test/fixtures/state-and-branching/` (tasks.md 1.1's
"fixtures válidos/inválidos"; the TS counterpart is
`flow-schema/test/state-and-branching-fixtures.test.ts`).

These fixtures are compiled by the REAL TS `compileCanvas` (see
`_generate-fixtures.tmp.test.ts` in flow-schema's git history / codegen
step) from a corresponding `*.canvas.json` — this file only ever consumes
the already-compiled `*.flow.ir.json`, proving the Python runtime executes
the exact same contract deterministically end-to-end (design.md's core
state-and-branching guarantee: same FlowIr + same input => same route,
every time).
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from flow_executor.compiler import ExecutionContext, compile_flow
from flow_schema import FlowIr

FIXTURES_DIR = (
    Path(__file__).resolve().parents[2] / "flow-schema" / "test" / "fixtures" / "state-and-branching"
)


def _load_flow_ir(name: str) -> FlowIr:
    raw = json.loads((FIXTURES_DIR / f"{name}.flow.ir.json").read_text())
    return FlowIr.model_validate(raw)


def _ctx() -> ExecutionContext:
    from flow_executor.adapters import AdapterRegistry

    return ExecutionContext(
        flow_id="fixture-run",
        version="0.1.0",
        schema_version="2026-02",
        session_id="sess-1",
        adapters=AdapterRegistry(),
        timeout_s=30.0,
        max_retries=1,
    )


def _initial_state(*, input_text: str = "", variables: dict | None = None) -> dict:
    return {
        "input_text": input_text,
        "input_audio": None,
        "variables": variables or {},
        "session_id": "sess-1",
        "current_text": input_text,
        "audio": None,
        "outbound_messages": [],
        "node_traces": {},
        "failures": [],
    }


async def _run(flow_ir: FlowIr, **state_overrides: object) -> dict:
    compiled = compile_flow(flow_ir, _ctx())
    return await compiled.ainvoke(_initial_state(**state_overrides))


def _executed_node_ids(final_state: dict) -> set[str]:
    return set(final_state["node_traces"].keys())


class TestFixturesAreLoadable:
    @pytest.mark.parametrize("name", ["valid-if-else", "valid-switch", "valid-set-variable"])
    def test_flow_ir_fixture_parses_and_compiles(self, name: str) -> None:
        flow_ir = _load_flow_ir(name)
        compile_flow(flow_ir, _ctx())  # must not raise


class TestIfElseFixtureDeterminism:
    async def test_matching_condition_always_routes_true(self) -> None:
        flow_ir = _load_flow_ir("valid-if-else")
        for _ in range(3):  # repeat runs: same input must always take the same route
            final_state = await _run(flow_ir, input_text="gold")
            assert _executed_node_ids(final_state) == {"input", "branch", "output_true"}

    async def test_non_matching_condition_always_routes_false(self) -> None:
        flow_ir = _load_flow_ir("valid-if-else")
        for _ in range(3):
            final_state = await _run(flow_ir, input_text="silver")
            assert _executed_node_ids(final_state) == {"input", "branch", "output_false"}


class TestSwitchFixtureDeterminism:
    @pytest.mark.parametrize(
        ("plan", "expected_extra_node"),
        [
            ("gold", "output_gold"),
            ("silver", "output_silver"),
            ("bronze", "output_default"),  # no matching case -> implicit default port
        ],
    )
    async def test_routes_to_the_matching_case_or_default(self, plan: str, expected_extra_node: str) -> None:
        flow_ir = _load_flow_ir("valid-switch")
        final_state = await _run(flow_ir, variables={"plan": plan})
        assert _executed_node_ids(final_state) == {"input", "sw", expected_extra_node}


class TestSetVariableFixtureDeterminism:
    async def test_writes_the_input_text_into_the_named_variable(self) -> None:
        flow_ir = _load_flow_ir("valid-set-variable")
        final_state = await _run(flow_ir, input_text="hello-fixture")
        assert final_state["variables"] == {"plan": "hello-fixture"}
        assert _executed_node_ids(final_state) == {"input", "set_plan", "output"}

    async def test_running_the_same_flow_twice_produces_identical_variables(self) -> None:
        flow_ir = _load_flow_ir("valid-set-variable")
        first = await _run(flow_ir, input_text="repeat-me")
        second = await _run(flow_ir, input_text="repeat-me")
        assert first["variables"] == second["variables"] == {"plan": "repeat-me"}
