"""tests/test_tracing.py — Observability Per Node (design.md §12,
specs/flow-execution "Observability Per Node"; specs/provider-adapters
"Secret Resolution"). Mirrors `packages/observability`'s own
`init_observability(trace_exporter=InMemorySpanExporter())` + `force_flush()`
test-DI pattern.

**A real, empirically-verified gotcha this file works around**:
OpenTelemetry's global `TracerProvider` is a process-wide singleton —
`set_tracer_provider()` silently no-ops (logs a warning, does nothing)
after the FIRST real call anywhere in the process, and `flow_executor`'s
own module-level tracer (`tracing._tracer`, resolved once at import time)
does not re-delegate to a later provider even if the global is forcibly
reset. In a whole-monorepo pytest run, some OTHER test file (in this
package or another) may call `init_observability()` before this one does.
`_capture_flow_executor_spans()` below handles BOTH cases: if a real SDK
`TracerProvider` already exists (some earlier test claimed the global
singleton), it attaches a fresh `SimpleSpanProcessor` directly to THAT
existing provider (which `flow_executor`'s tracer is unavoidably bound
to); otherwise it performs the normal, first-ever `init_observability()`
registration. Verified directly against the installed OTel SDK — see this
batch's apply-progress for the experiment.
"""

from __future__ import annotations

import logging
from collections.abc import Iterator
from contextlib import contextmanager

from fakes import FakeLlmAdapter
from flow_executor import AdapterRegistry, execute
from flow_schema import FlowIr
from observability import init_observability
from opentelemetry import trace as trace_api
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter


@contextmanager
def _capture_flow_executor_spans(service_name: str) -> Iterator[InMemorySpanExporter]:
    """Yields an `InMemorySpanExporter` guaranteed to receive every span
    `flow_executor.tracing` emits during the `with` block, regardless of
    whether an earlier test already claimed OTel's global TracerProvider
    singleton — see this module's docstring.

    Callers MUST call `_flush(exporter)` before reading
    `exporter.get_finished_spans()` — see that helper's docstring for why
    (the `init_observability()` branch uses a real `BatchSpanProcessor`,
    which buffers).
    """
    exporter = InMemorySpanExporter()
    existing_provider = trace_api.get_tracer_provider()
    if isinstance(existing_provider, TracerProvider):
        # A real SDK provider is already the process-wide singleton —
        # `flow_executor`'s cached tracer is (or will be) bound to THIS
        # object, not a new one `init_observability()` would create (that
        # call would silently no-op).
        existing_provider.add_span_processor(SimpleSpanProcessor(exporter))
        yield exporter
    else:
        handle = init_observability(service_name=service_name, trace_exporter=exporter)
        try:
            yield exporter
        finally:
            handle.shutdown()


def _flush(exporter: InMemorySpanExporter) -> None:
    """Forces the active span processor to export right now, then reads
    nothing itself (callers still call `exporter.get_finished_spans()`).

    Harmless/no-op when the active processor is a `SimpleSpanProcessor`
    (nothing is ever buffered); REQUIRED when it is a `BatchSpanProcessor`
    (`init_observability()`'s default) — without this, `execute()` returning
    is no guarantee the batch has been exported yet, and
    `get_finished_spans()` would see an empty list. Verified empirically
    during this batch: the very first version of this test read spans
    before flushing and failed with 0 root spans found.
    """
    provider = trace_api.get_tracer_provider()
    if isinstance(provider, TracerProvider):
        provider.force_flush()


def _node(node_id: str, node_type: str, **kwargs: object) -> dict:
    return {"id": node_id, "type": node_type, "config": {}, **kwargs}


def _edge(source: str, target: str, port: str = "text") -> dict:
    return {"from": {"node": source, "port": port}, "to": {"node": target, "port": port}}


def _three_node_flow_ir() -> FlowIr:
    return FlowIr(
        schemaVersion="2026-01",
        flowId="tracing-test-flow",
        version="0.1.0",
        nodes=[
            _node("n1", "chat_input", outputs=["text"]),
            _node(
                "n2",
                "llm",
                config={"provider": "openai", "model": "gpt-4.1"},
                inputs=["text"],
                outputs=["response"],
            ),
            _node("n3", "chat_output", inputs=["response"]),
        ],
        edges=[_edge("n1", "n2"), _edge("n2", "n3", port="response")],
    )


def test_one_root_span_and_one_child_span_per_executed_node() -> None:
    with _capture_flow_executor_spans("test-flow-executor") as exporter:
        fake = FakeLlmAdapter(response="hola desde el bot")
        result = execute(
            _three_node_flow_ir(),
            input_text="hola",
            adapters=AdapterRegistry(llm={"openai": fake}),
        )
        _flush(exporter)
        finished = exporter.get_finished_spans()

    assert result.status == "success"

    roots = [s for s in finished if s.name == "flow.execute"]
    children = [s for s in finished if s.name == "flow.node"]

    assert len(roots) == 1
    # Exactly one child span per executed node (specs/flow-execution
    # "Span count matches executed node count") — 3 nodes, 3 child spans.
    assert len(children) == 3
    assert {s.attributes["flow.node_id"] for s in children} == {"n1", "n2", "n3"}

    root_trace_id = format(roots[0].context.trace_id, "032x")
    # RunResult.traceId equals the root span's trace id.
    assert result.trace_id == root_trace_id
    # Every child span shares the root's trace id (real parent/child
    # correlation, not just "some spans exist").
    for child in children:
        assert format(child.context.trace_id, "032x") == root_trace_id


def test_secret_value_never_appears_in_a_span_attribute_or_log(monkeypatch, caplog) -> None:
    """Secret-hygiene sweep (specs/provider-adapters "Secret Resolution"):
    a sentinel env var's VALUE must appear in NO exported span attribute
    and NO captured log record, even though a config naming the variable
    is used for a real, successful run (ADR-0009: only the NAME is ever
    allowed to be public/logged, never the value).
    """
    sentinel_value = "sk-super-secret-sentinel-value-should-never-leak"
    monkeypatch.setenv("SENTINEL_API_KEY", sentinel_value)
    caplog.set_level(logging.INFO, logger="flow_executor")

    with _capture_flow_executor_spans("test-flow-executor-secrets") as exporter:
        flow_ir = FlowIr(
            schemaVersion="2026-01",
            flowId="secret-hygiene-flow",
            version="0.1.0",
            nodes=[
                _node("n1", "chat_input", outputs=["text"]),
                _node(
                    "n2",
                    "llm",
                    config={
                        "provider": "openai",
                        "model": "gpt-4.1",
                        "apiKeyEnvVar": "SENTINEL_API_KEY",
                    },
                    inputs=["text"],
                    outputs=["response"],
                ),
                _node("n3", "chat_output", inputs=["response"]),
            ],
            edges=[_edge("n1", "n2"), _edge("n2", "n3", port="response")],
        )
        fake = FakeLlmAdapter(response="ok")
        result = execute(flow_ir, input_text="hola", adapters=AdapterRegistry(llm={"openai": fake}))
        _flush(exporter)
        finished = exporter.get_finished_spans()

    assert result.status == "success"

    for span in finished:
        for value in span.attributes.values():
            assert sentinel_value not in str(value)

    for record in caplog.records:
        assert sentinel_value not in record.getMessage()
