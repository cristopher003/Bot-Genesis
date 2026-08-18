"""pytest — runtime-api's `/run` endpoint, now genuinely executing a
`FlowIr` end-to-end via `flow_executor.execute()` (design.md §10,
specs/run-endpoint).

Replaces the 3 stub-era `501`-asserting tests (see apply-progress.md
Batch 3, Deviation 4: they asserted the OLD stub's unconditional
`NotImplementedError`/`501` behavior, which Phase 6 correctly removed —
these tests were failing for the RIGHT reason, because the engine now
genuinely works) with real-execution assertions:

- `400` without `flowIr` (specs/run-endpoint "RunRequest Requires flowIr")
- `200` + `status="success"` with a fake LLM adapter, real output text and
  a populated `traceId` (specs/run-endpoint "ExecutionResult to RunResult
  Mapping", "TraceId Propagation")
- `200` + `status="error"` (never `500`/`501`) for each documented failure
  mode named in proposal.md's Success Criteria: adapter failure, unknown
  node type, unknown provider, timeout (specs/run-endpoint "Error-Status
  Semantics")
"""

from __future__ import annotations

import time

from app.main import app
from fastapi.testclient import TestClient
from flow_executor import AdapterRegistry
from run_test_fakes import FakeLlmAdapter, chat_llm_flow_ir, override_adapters

client = TestClient(app)


def _run_request(flow_ir: dict | None, **overrides: object) -> dict:
    body: dict = {
        "schemaVersion": "2026-01",
        "flowId": (flow_ir or {}).get("flowId", "bot-run-test"),
        "version": "0.1.0",
        "input": {"text": "hola"},
    }
    if flow_ir is not None:
        body["flowIr"] = flow_ir
    body.update(overrides)
    return body


def test_run_endpoint_rejects_invalid_body() -> None:
    response = client.post("/run", json={"flowId": "bot-1"})  # missing required fields
    assert response.status_code == 422


def test_run_endpoint_rejects_a_request_without_flow_ir() -> None:
    # specs/run-endpoint "RunRequest Requires flowIr" — Scenario: Request
    # without flowIr is rejected. flowIr is optional at the SCHEMA level
    # (Phase 2, additive/backward-compatible) but required at this route.
    response = client.post("/run", json=_run_request(None))
    assert response.status_code == 400


def test_run_endpoint_rejects_a_request_with_an_invalid_flow_ir() -> None:
    # A flowIr that is schema-valid JSON but not a valid FlowIr (missing
    # nodes/edges/etc.) must also be a 400, not a 422/500 — gate-validated
    # via flow_schema.validate_flow_ir before FlowIr.model_validate() ever
    # runs.
    response = client.post("/run", json=_run_request({"not": "a valid flow ir"}))
    assert response.status_code == 400


def test_run_endpoint_executes_successfully_and_returns_a_real_run_result() -> None:
    # specs/run-endpoint "ExecutionResult to RunResult Mapping" — Scenario:
    # Successful execution maps output. "TraceId Propagation" — traceId is
    # populated from the real root span.
    fake = FakeLlmAdapter(response="hola desde el bot")
    with override_adapters(AdapterRegistry(llm={"openai": fake})):
        response = client.post("/run", json=_run_request(chat_llm_flow_ir()))
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "success"
    assert body["output"]["text"] == "hola desde el bot"
    assert body["traceId"]
    assert len(fake.calls) == 1


def test_run_endpoint_echoes_caller_supplied_session_id() -> None:
    fake = FakeLlmAdapter()
    with override_adapters(AdapterRegistry(llm={"openai": fake})):
        response = client.post(
            "/run", json=_run_request(chat_llm_flow_ir(), sessionId="session-abc")
        )
    assert response.status_code == 200
    assert response.json()["sessionId"] == "session-abc"


def test_run_endpoint_generates_a_session_id_when_the_caller_omits_one() -> None:
    fake = FakeLlmAdapter()
    with override_adapters(AdapterRegistry(llm={"openai": fake})):
        response = client.post("/run", json=_run_request(chat_llm_flow_ir()))
    assert response.status_code == 200
    assert response.json()["sessionId"]


class TestErrorStatusSemanticsNeverA500Or501:
    """specs/run-endpoint "Error-Status Semantics" — every documented
    failure mode is HTTP `200` with a `status="error"` body, matching
    flow_executor's own error-as-value contract one layer up.
    """

    def test_adapter_failure_yields_200_with_error_body(self) -> None:
        # specs/run-endpoint's literal named scenario: "Adapter failure
        # yields HTTP 200 with error body".
        fake = FakeLlmAdapter(fail_with=RuntimeError("provider exploded"))
        with override_adapters(AdapterRegistry(llm={"openai": fake})):
            response = client.post("/run", json=_run_request(chat_llm_flow_ir()))
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "error"
        assert body["error"]
        assert body["traceId"]

    def test_unknown_node_type_yields_200_with_error_body(self) -> None:
        flow_ir = chat_llm_flow_ir()
        flow_ir["nodes"][1]["type"] = "some_totally_unknown_kind"
        response = client.post("/run", json=_run_request(flow_ir))
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "error"
        assert "some_totally_unknown_kind" in (body["error"] or "")
        assert body["traceId"]

    def test_unknown_provider_yields_200_with_error_body(self) -> None:
        flow_ir = chat_llm_flow_ir()
        flow_ir["nodes"][1]["config"] = {"provider": "does-not-exist", "model": "x"}
        with override_adapters(AdapterRegistry(llm={"openai": FakeLlmAdapter()})):
            response = client.post("/run", json=_run_request(flow_ir))
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "error"
        assert body["traceId"]

    def test_timeout_yields_200_with_error_body_and_does_not_hang(self) -> None:
        fake = FakeLlmAdapter(delay_s=5.0)
        flow_ir = chat_llm_flow_ir()
        flow_ir["policies"] = {"timeoutMs": 50, "maxRetries": 0}
        started = time.perf_counter()
        with override_adapters(AdapterRegistry(llm={"openai": fake})):
            response = client.post("/run", json=_run_request(flow_ir))
        elapsed = time.perf_counter() - started
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "error"
        assert elapsed < 1.0  # cancelled at ~50ms, not the fake's 5s delay
