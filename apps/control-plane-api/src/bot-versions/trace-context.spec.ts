import { resolveTraceparent } from "./trace-context.js";

const VALID = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";

describe("resolveTraceparent", () => {
  it("forwards a well-formed traceparent verbatim", () => {
    expect(resolveTraceparent(VALID)).toBe(VALID);
  });

  it("synthesizes a fresh, SAMPLED (01) traceparent when the header is absent", () => {
    const result = resolveTraceparent(undefined);
    expect(result).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
  });

  it("synthesizes a fresh traceparent when the header is not a string", () => {
    const result = resolveTraceparent(["not", "a", "string"]);
    expect(result).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
  });

  it("synthesizes a fresh traceparent when the trace-id is all zeroes", () => {
    const allZeroTraceId = "00-00000000000000000000000000000000-00f067aa0ba902b7-01";
    const result = resolveTraceparent(allZeroTraceId);
    expect(result).not.toBe(allZeroTraceId);
    expect(result).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
  });

  it("synthesizes a fresh traceparent when the parent-id is all zeroes", () => {
    const allZeroParentId = "00-4bf92f3577b34da6a3ce929d0e0e4736-0000000000000000-01";
    const result = resolveTraceparent(allZeroParentId);
    expect(result).not.toBe(allZeroParentId);
  });

  it("synthesizes a fresh traceparent when the version is not 00", () => {
    const wrongVersion = "01-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";
    const result = resolveTraceparent(wrongVersion);
    expect(result).not.toBe(wrongVersion);
  });

  it("produces a DIFFERENT synthesized value on each call (real randomness, not a fixed placeholder)", () => {
    const first = resolveTraceparent(undefined);
    const second = resolveTraceparent(undefined);
    expect(first).not.toBe(second);
  });
});
