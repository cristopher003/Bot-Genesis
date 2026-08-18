/**
 * @bot-genesis/observability — real OpenTelemetry Node SDK wrapper.
 *
 * Per ADR-0008 ("OpenTelemetry desde el inicio") and design.md's package
 * layout table: dual, but NOT codegen'd — this is a parallel,
 * language-specific wrapper around the OTel Node SDK, hand-mirrored (same
 * function names/shape) by python/observability/__init__.py, not derived
 * from a shared JSON Schema (there is no wire-format contract here, just an
 * SDK bootstrap surface).
 *
 * Scope: SDK instrumentation setup only — tracer/meter init + OTLP exporter
 * config. This package does NOT run or configure an OTel Collector service
 * (docker-compose.yml deliberately has none, per design.md). Consumers
 * (apps/control-plane-api, apps/runtime-api) call `initObservability()` once
 * at process startup and `getTracer()`/`getMeter()` wherever they need to
 * create spans/instruments.
 */
import { NodeSDK } from "@opentelemetry/sdk-node";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from "@opentelemetry/semantic-conventions";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http";
import { PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";
import type { SpanExporter } from "@opentelemetry/sdk-trace-base";
import { metrics, trace } from "@opentelemetry/api";
import type { Meter, Tracer } from "@opentelemetry/api";

/**
 * Default OTLP/HTTP collector endpoint (base URL — `/v1/traces` and
 * `/v1/metrics` are appended per signal). Overridable per service via
 * `ObservabilityConfig.otlpEndpoint` or the `OTEL_EXPORTER_OTLP_ENDPOINT`
 * env var (read by the exporters themselves if `otlpEndpoint` is omitted).
 */
export const DEFAULT_OTLP_ENDPOINT = "http://localhost:4318";

export interface ObservabilityConfig {
  /** Required — becomes the `service.name` resource attribute. */
  serviceName: string;
  /** Optional — becomes the `service.version` resource attribute. */
  serviceVersion?: string;
  /** Base OTLP/HTTP endpoint. Defaults to DEFAULT_OTLP_ENDPOINT. */
  otlpEndpoint?: string;
  /**
   * Dependency-injection hook for tests: pass a fake/in-memory
   * SpanExporter instead of a real OTLPTraceExporter so unit tests never
   * attempt a real network call. Production callers should omit this.
   */
  traceExporter?: SpanExporter;
}

export interface ObservabilityHandle {
  /** The underlying NodeSDK instance, in case a caller needs raw access. */
  sdk: NodeSDK;
  /**
   * Forces the active span processor to export any buffered spans right
   * now, without shutting anything down. Useful for tests (assert on an
   * injected in-memory exporter) and for pre-shutdown draining in
   * short-lived processes (e.g. serverless). NodeSDK itself does not expose
   * this, so it is implemented via the OTel API's global TracerProvider
   * (registered synchronously by `sdk.start()`).
   */
  forceFlush: () => Promise<void>;
  /** Flushes and shuts down all registered exporters. Call on process exit. */
  shutdown: () => Promise<void>;
}

/**
 * `trace.getTracerProvider()` always returns a `ProxyTracerProvider` — the
 * real provider registered by `NodeSDK#start()` is its delegate. Both
 * expose `forceFlush()` but the OTel API's `TracerProvider` interface
 * (deliberately minimal — just `getTracer()`) does not declare it, so a
 * narrow local type is used here instead of `any`.
 */
interface FlushableTracerProvider {
  getDelegate?: () => FlushableTracerProvider;
  forceFlush?: () => Promise<void>;
}

/**
 * Initializes the OTel Node SDK for the calling service: registers a
 * resource (service.name/service.version), an OTLP trace exporter and an
 * OTLP metric exporter (via a periodic reader), then starts the SDK.
 *
 * Call this ONCE per process, as early as possible (before other imports
 * that create spans), per OTel Node SDK conventions.
 */
export function initObservability(config: ObservabilityConfig): ObservabilityHandle {
  const endpoint = config.otlpEndpoint ?? DEFAULT_OTLP_ENDPOINT;

  const resource = resourceFromAttributes({
    [ATTR_SERVICE_NAME]: config.serviceName,
    [ATTR_SERVICE_VERSION]: config.serviceVersion ?? "0.0.0",
  });

  const traceExporter =
    config.traceExporter ?? new OTLPTraceExporter({ url: `${endpoint}/v1/traces` });

  const metricReader = new PeriodicExportingMetricReader({
    exporter: new OTLPMetricExporter({ url: `${endpoint}/v1/metrics` }),
  });

  const sdk = new NodeSDK({
    resource,
    traceExporter,
    metricReader,
  });

  sdk.start();

  return {
    sdk,
    forceFlush: async () => {
      const provider = trace.getTracerProvider() as unknown as FlushableTracerProvider;
      const delegate = provider.getDelegate ? provider.getDelegate() : provider;
      await delegate.forceFlush?.();
    },
    shutdown: () => sdk.shutdown(),
  };
}

/**
 * Returns a named Tracer from the global TracerProvider (registered by
 * `initObservability`). Safe to call before `initObservability` runs — the
 * OTel API returns a no-op tracer until a real provider is registered,
 * matching upstream OTel semantics.
 */
export function getTracer(name: string, version?: string): Tracer {
  return trace.getTracer(name, version);
}

/**
 * Returns a named Meter from the global MeterProvider (registered by
 * `initObservability`). Same no-op-until-registered semantics as
 * `getTracer`.
 */
export function getMeter(name: string, version?: string): Meter {
  return metrics.getMeter(name, version);
}
