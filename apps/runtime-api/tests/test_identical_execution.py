"""apps/runtime-api/tests/test_identical_execution.py — the ADR-0002
identical-execution guarantee, asserted rather than assumed (design.md
§13's "The ADR-0002 identical-execution test — with zero standalone-runtime
diffs"; proposal.md's Success Criteria: "apps/standalone-runtime has zero
source-file diffs, and its test calling run_standalone(flow_ir) executes
the same flow with the same output as /run").

`standalone_runtime.entrypoint.run_standalone()` is annotated `-> None`
and DISCARDS its result, so it cannot itself be diffed against `/run`'s
response — changing that return type would be a source diff to
`apps/standalone-runtime`, which the same success criterion forbids. This
test instead exercises the shared engine through standalone-runtime's OWN
import path directly (`standalone_runtime.entrypoint.execute`, the exact
function object `run_standalone()` calls internally and
`test_regression_single_executor.py` already proves is identical to
`apps/runtime-api`'s), alongside `/run`'s real HTTP surface — proving both
apps resolve to, and produce identical output from, the one shared engine.
"""

from __future__ import annotations

from app.main import app
from fastapi.testclient import TestClient
from flow_executor import AdapterRegistry
from flow_schema import FlowIr
from run_test_fakes import FakeLlmAdapter, chat_llm_flow_ir, override_adapters
from standalone_runtime.entrypoint import execute as standalone_execute

client = TestClient(app)


def test_standalone_and_run_endpoint_produce_the_same_result_for_the_same_flow() -> None:
    flow_ir_dict = chat_llm_flow_ir(flow_id="identical-execution-flow")

    # 1. Via standalone-runtime's own import path — the exact function
    # object apps/standalone-runtime resolves (see
    # test_regression_single_executor.py's identity guard).
    standalone_result = standalone_execute(
        FlowIr.model_validate(flow_ir_dict),
        input_text="hola",
        adapters=AdapterRegistry(llm={"openai": FakeLlmAdapter(response="hola desde el bot")}),
    )

    # 2. Via runtime-api's real HTTP surface, same flow, an equivalent fake.
    with override_adapters(
        AdapterRegistry(llm={"openai": FakeLlmAdapter(response="hola desde el bot")})
    ):
        response = client.post(
            "/run",
            json={
                "schemaVersion": "2026-01",
                "flowId": flow_ir_dict["flowId"],
                "version": flow_ir_dict["version"],
                "input": {"text": "hola"},
                "flowIr": flow_ir_dict,
            },
        )

    assert standalone_result.status == "success"
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == standalone_result.status
    assert body["output"]["text"] == standalone_result.output["text"]
    # trace_id/session_id are per-execution and deliberately NOT compared —
    # only the identical-EXECUTION property (same flow, same fake, same
    # output) is the guarantee under test.
