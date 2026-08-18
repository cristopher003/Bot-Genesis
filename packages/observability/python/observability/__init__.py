"""observability — real OpenTelemetry Python SDK wrapper.

Per ADR-0008 ("OpenTelemetry desde el inicio") and design.md's package
layout table: dual, but NOT codegen'd — this is a parallel, language-
specific wrapper around the OTel Python SDK, hand-mirrored (same
function/field names and shape) with ../../src/index.ts's TypeScript
surface, not derived from a shared JSON Schema (there is no wire-format
contract here, just an SDK bootstrap surface).

Scope: SDK instrumentation setup only — tracer/meter init + OTLP exporter
config. This package does NOT run or configure an OTel Collector service
(docker-compose.yml deliberately has none, per design.md). Consumers
(apps/runtime-api, apps/standalone-runtime) call `init_observability()` once
at process startup and `get_tracer()`/`get_meter()` wherever they need to
create spans/instruments.
"""

from __future__ import annotations

from dataclasses import dataclass

from opentelemetry import metrics as metrics_api
from opentelemetry import trace as trace_api
from opentelemetry.exporter.otlp.proto.http.metric_exporter import OTLPMetricExporter
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.metrics import Meter
from opentelemetry.sdk.metrics import MeterProvider
from opentelemetry.sdk.metrics.export import PeriodicExportingMetricReader
from opentelemetry.sdk.resources import SERVICE_NAME, SERVICE_VERSION, Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor, SpanExporter
from opentelemetry.trace import Tracer

#: Default OTLP/HTTP collector endpoint (base URL — `/v1/traces` and
#: `/v1/metrics` are appended per signal). Mirrors the TS side's
#: DEFAULT_OTLP_ENDPOINT exactly.
DEFAULT_OTLP_ENDPOINT = "http://localhost:4318"


@dataclass
class ObservabilityHandle:
    tracer_provider: TracerProvider
    meter_provider: MeterProvider

    def force_flush(self) -> None:
        """Forces the active span/metric processors to export right now,
        without shutting anything down. Useful for tests (assert on an
        injected in-memory exporter) and for pre-shutdown draining in
        short-lived processes.
        """
        self.tracer_provider.force_flush()
        self.meter_provider.force_flush()

    def shutdown(self) -> None:
        """Flushes and shuts down all registered exporters. Call on
        process exit (e.g. a FastAPI shutdown event handler).
        """
        self.tracer_provider.shutdown()
        self.meter_provider.shutdown()


def init_observability(
    service_name: str,
    service_version: str = "0.0.0",
    otlp_endpoint: str = DEFAULT_OTLP_ENDPOINT,
    trace_exporter: SpanExporter | None = None,
) -> ObservabilityHandle:
    """Initializes the OTel Python SDK for the calling service: registers a
    Resource (service.name/service.version), a BatchSpanProcessor wrapping
    an OTLP (or injected) trace exporter, and a PeriodicExportingMetricReader
    wrapping an OTLP metric exporter — then registers both providers
    globally via ``opentelemetry.trace``/``opentelemetry.metrics``.

    Call this ONCE per process, as early as possible, per OTel Python SDK
    conventions.

    Args:
        service_name: becomes the ``service.name`` resource attribute.
        service_version: becomes the ``service.version`` resource attribute.
        otlp_endpoint: base OTLP/HTTP endpoint (defaults to
            DEFAULT_OTLP_ENDPOINT).
        trace_exporter: dependency-injection hook for tests — pass an
            in-memory SpanExporter instead of a real OTLPSpanExporter so
            unit tests never attempt a real network call. Production
            callers should omit this.
    """
    resource = Resource.create({SERVICE_NAME: service_name, SERVICE_VERSION: service_version})

    tracer_provider = TracerProvider(resource=resource)
    exporter = trace_exporter or OTLPSpanExporter(endpoint=f"{otlp_endpoint}/v1/traces")
    tracer_provider.add_span_processor(BatchSpanProcessor(exporter))
    trace_api.set_tracer_provider(tracer_provider)

    metric_reader = PeriodicExportingMetricReader(
        OTLPMetricExporter(endpoint=f"{otlp_endpoint}/v1/metrics")
    )
    meter_provider = MeterProvider(resource=resource, metric_readers=[metric_reader])
    metrics_api.set_meter_provider(meter_provider)

    return ObservabilityHandle(tracer_provider=tracer_provider, meter_provider=meter_provider)


def get_tracer(name: str, version: str | None = None) -> Tracer:
    """Returns a named Tracer from the global TracerProvider (registered by
    `init_observability`). Safe to call before `init_observability` runs —
    the OTel API returns a no-op tracer until a real provider is
    registered, matching upstream OTel semantics.
    """
    return trace_api.get_tracer(name, version)


def get_meter(name: str, version: str | None = None) -> Meter:
    """Returns a named Meter from the global MeterProvider (registered by
    `init_observability`). Same no-op-until-registered semantics as
    `get_tracer`.
    """
    return metrics_api.get_meter(name, version)
