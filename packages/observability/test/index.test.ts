import { InMemorySpanExporter } from "@opentelemetry/sdk-trace-base";
import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_OTLP_ENDPOINT,
  getMeter,
  getTracer,
  initObservability,
  type ObservabilityHandle,
} from "../src/index.js";

describe("DEFAULT_OTLP_ENDPOINT", () => {
  it("is a real http endpoint, base URL only (no /v1/... suffix)", () => {
    expect(DEFAULT_OTLP_ENDPOINT).toBe("http://localhost:4318");
  });
});

describe("initObservability", () => {
  let handle: ObservabilityHandle | undefined;

  afterEach(async () => {
    if (handle) {
      await handle.shutdown();
      handle = undefined;
    }
  });

  it("starts a real NodeSDK and records spans through an injected in-memory exporter", async () => {
    const memoryExporter = new InMemorySpanExporter();
    handle = initObservability({
      serviceName: "test-service",
      serviceVersion: "1.2.3",
      traceExporter: memoryExporter,
    });

    const tracer = getTracer("test-suite");
    const span = tracer.startSpan("unit-test-span");
    span.end();

    // Force the batch processor to export now, without shutting anything
    // down — InMemorySpanExporter.shutdown() clears its buffer, so reading
    // finished spans must happen via forceFlush, before shutdown.
    await handle.forceFlush();

    const finished = memoryExporter.getFinishedSpans();
    expect(finished.length).toBeGreaterThanOrEqual(1);
    expect(finished.some((s) => s.name === "unit-test-span")).toBe(true);
    expect(finished[0].resource.attributes["service.name"]).toBe("test-service");
    expect(finished[0].resource.attributes["service.version"]).toBe("1.2.3");
  });

  it("getMeter returns a usable Meter that can create a counter instrument", () => {
    const memoryExporter = new InMemorySpanExporter();
    handle = initObservability({ serviceName: "test-service", traceExporter: memoryExporter });

    const meter = getMeter("test-suite");
    const counter = meter.createCounter("test_counter");
    expect(() => counter.add(1, { unit: "test" })).not.toThrow();
  });
});
