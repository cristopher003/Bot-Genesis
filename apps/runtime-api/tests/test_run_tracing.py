"""tests/test_run_tracing.py — Phase 10, task 10.2 / Phase 11, task 11.8:
span assertion through the REAL `/run` HTTP surface, not just at the
`flow_executor.execute()` level (that level is already covered by
`packages/flow-executor/tests/test_tracing.py`'s
`test_one_root_span_and_one_child_span_per_executed_node`).

proposal.md's Success Criteria and tasks.md's task 10.2 both name the HTTP
response field literally: **`RunResult.traceId`** (the wire-contract name
one layer above `ExecutionResult.trace_id`). This file is the one place in
the suite that asserts, through a real HTTP round-trip, that:

1. an injected in-memory `SpanExporter` observes exactly one root
   `flow.execute` span and exactly one child `flow.node` span per executed
   node (specs/flow-execution "Observability Per Node"), and
2. the HTTP response body's `traceId` field equals that root span's trace
   id (specs/run-endpoint "TraceId Propagation").

Reuses the exact `_capture_flow_executor_spans`/`_flush` defensive pattern
already established and empirically verified in
`packages/flow-executor/tests/test_tracing.py` (see that file's docstring
for the full justification): OTel's global `TracerProvider` is a
process-wide singleton, so whichever test file in a whole-repo pytest run
claims it first via `init_observability()` "wins" for the rest of the
session; every other file must attach an additional span processor to
that SAME provider rather than trying to register a second one (which
silently no-ops). `apps/runtime-api/app/main.py`'s own
`init_observability()` call only runs under a real `uvicorn` process (its
`lifespan` context manager is never triggered by `TestClient(app)` without
a `with`-block — verified in Batch 4), so this test sets up its own
capture exactly like flow-executor's file does.
"""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager

from app.main import app
from fastapi.testclient import TestClient
from flow_executor import AdapterRegistry
from observability import init_observability
from opentelemetry import trace as trace_api
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from run_test_fakes import FakeLlmAdapter, chat_llm_flow_ir, override_adapters

client = TestClient(app)


@contextmanager
def _capture_spans(service_name: str) -> Iterator[InMemorySpanExporter]:
    """Identical defensive pattern to
    `packages/flow-executor/tests/test_tracing.py::_capture_flow_executor_spans`
    — see this module's docstring for why it must be identical.
    """
    exporter = InMemorySpanExporter()
    existing_provider = trace_api.get_tracer_provider()
    if isinstance(existing_provider, TracerProvider):
        existing_provider.add_span_processor(SimpleSpanProcessor(exporter))
        yield exporter
    else:
        handle = init_observability(service_name=service_name, trace_exporter=exporter)
        try:
            yield exporter
        finally:
            handle.shutdown()


def _flush(exporter: InMemorySpanExporter) -> None:
    provider = trace_api.get_tracer_provider()
    if isinstance(provider, TracerProvider):
        provider.force_flush()


def test_post_run_emits_one_root_span_and_one_child_span_per_node_and_trace_id_matches() -> None:
    # specs/flow-execution "Observability Per Node" (Scenario: "Span count
    # matches executed node count") + specs/run-endpoint "TraceId
    # Propagation" (Scenario: "traceId matches the root span") — combined,
    # through the real /run HTTP surface, per tasks.md 10.2/11.8.
    fake = FakeLlmAdapter(response="hola desde el bot")
    flow_ir = chat_llm_flow_ir()

    with _capture_spans("test-runtime-api-tracing") as exporter:
        with override_adapters(AdapterRegistry(llm={"openai": fake})):
            response = client.post(
                "/run",
                json={
                    "schemaVersion": "2026-01",
                    "flowId": flow_ir["flowId"],
                    "version": flow_ir["version"],
                    "input": {"text": "hola"},
                    "flowIr": flow_ir,
                },
            )
        _flush(exporter)
        finished = exporter.get_finished_spans()

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "success"

    roots = [s for s in finished if s.name == "flow.execute"]
    children = [s for s in finished if s.name == "flow.node"]

    assert len(roots) == 1
    # chat_input -> llm -> chat_output (chat_llm_flow_ir's 3 nodes: "in",
    # "llm", "out") -- exactly one child span per executed node.
    assert len(children) == 3
    assert {s.attributes["flow.node_id"] for s in children} == {"in", "llm", "out"}

    root_trace_id = format(roots[0].context.trace_id, "032x")
    # THE literal proposal.md/tasks.md assertion: the HTTP response's
    # `traceId` field (RunResult.traceId) equals the root span's trace id —
    # one layer above ExecutionResult.trace_id, which is what
    # packages/flow-executor/tests/test_tracing.py already covers.
    assert body["traceId"] == root_trace_id
    for child in children:
        assert format(child.context.trace_id, "032x") == root_trace_id
