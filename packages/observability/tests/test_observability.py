"""pytest suite for observability: real OTel Python SDK wrapper, mirroring
the Vitest suite in ../test/index.test.ts against the same API surface
(init_observability/get_tracer/get_meter).
"""

from __future__ import annotations

from observability import DEFAULT_OTLP_ENDPOINT, get_meter, get_tracer, init_observability
from opentelemetry import trace as trace_api
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter


def test_default_otlp_endpoint_is_a_real_base_url() -> None:
    assert DEFAULT_OTLP_ENDPOINT == "http://localhost:4318"


def test_init_observability_starts_a_real_sdk_and_records_spans() -> None:
    memory_exporter = InMemorySpanExporter()

    # GOTCHA discovered while adding real span-recording tests elsewhere in
    # the monorepo (packages/flow-executor's Phase 6 tracing suite):
    # OpenTelemetry's global TracerProvider is a process-wide singleton —
    # `set_tracer_provider()` silently no-ops (logs a warning, registers
    # nothing) once ANY provider has been set anywhere in the process. In a
    # whole-monorepo `pytest` run, a DIFFERENT package's test suite may
    # call `init_observability()` before this one does (test collection
    # order is not something this suite controls or should depend on).
    # When that has already happened, attach a fresh SimpleSpanProcessor
    # directly to the EXISTING real provider instead of calling
    # `init_observability()` again (which would be a no-op and leave
    # `memory_exporter` receiving nothing).
    existing_provider = trace_api.get_tracer_provider()
    if isinstance(existing_provider, TracerProvider):
        existing_provider.add_span_processor(SimpleSpanProcessor(memory_exporter))
        handle = None
    else:
        handle = init_observability(
            service_name="test-service",
            service_version="1.2.3",
            trace_exporter=memory_exporter,
        )

    tracer = get_tracer("test-suite")
    with tracer.start_as_current_span("unit-test-span"):
        pass

    if handle is not None:
        # Force the batch processor to export now, without shutting
        # anything down — InMemorySpanExporter.shutdown() clears its
        # buffer, so reading finished spans must happen via force_flush,
        # before shutdown (same ordering gotcha the TS side's test comment
        # documents). SimpleSpanProcessor (the fallback branch above)
        # exports synchronously on span end, so no flush is needed there.
        handle.force_flush()

    finished = memory_exporter.get_finished_spans()
    assert len(finished) >= 1
    assert any(s.name == "unit-test-span" for s in finished)
    if handle is not None:
        # Resource attributes are only asserted on the "we registered the
        # provider ourselves" path — on the fallback path, the resource
        # belongs to whichever service registered the provider first, not
        # this test.
        assert finished[0].resource.attributes["service.name"] == "test-service"
        assert finished[0].resource.attributes["service.version"] == "1.2.3"
        handle.shutdown()


def test_get_meter_returns_a_usable_meter_that_can_create_a_counter() -> None:
    memory_exporter = InMemorySpanExporter()
    handle = init_observability(service_name="test-service", trace_exporter=memory_exporter)

    meter = get_meter("test-suite")
    counter = meter.create_counter("test_counter")
    counter.add(1, {"unit": "test"})  # must not raise

    handle.shutdown()
