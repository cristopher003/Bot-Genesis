import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAGE_SIZE,
  SCHEMA_VERSION,
  toPageResult,
  validateRunRequest,
  validateRunResult,
} from "../src/index.js";
import type { RunRequest } from "../src/index.js";

describe("SCHEMA_VERSION", () => {
  it("is the calendar-tagged wire-format contract version", () => {
    expect(SCHEMA_VERSION).toBe("2026-01");
  });
});

describe("validateRunRequest", () => {
  const validRequest = {
    schemaVersion: "2026-01",
    flowId: "bot-001",
    version: "0.1.0",
    input: { text: "hola" },
  };

  it("accepts a valid /run request body", () => {
    const result = validateRunRequest(validRequest);
    expect(result.valid).toBe(true);
    expect(result.data).toEqual(validRequest);
  });

  it("accepts sessionId + variables", () => {
    const result = validateRunRequest({
      ...validRequest,
      sessionId: "sess-1",
      variables: { locale: "es-EC" },
    });
    expect(result.valid).toBe(true);
  });

  it("rejects a request missing required `input`", () => {
    const { input: _drop, ...missingInput } = validRequest;
    const result = validateRunRequest(missingInput);
    expect(result.valid).toBe(false);
    expect(result.errors?.some((e) => e.params?.missingProperty === "input")).toBe(true);
  });

  it("rejects additional/unexpected top-level properties", () => {
    const result = validateRunRequest({ ...validRequest, extra: "nope" });
    expect(result.valid).toBe(false);
  });

  it("accepts a flowIr-less request and yields no flowIr key (backward-compat proof)", () => {
    // flowIr is OPTIONAL and additive (design.md §9) — a body built before
    // this change (no flowIr field at all) must still validate cleanly.
    const result = validateRunRequest(validRequest);
    expect(result.valid).toBe(true);
    expect(result.data).not.toHaveProperty("flowIr");
  });

  it("accepts a request with an inline flowIr object", () => {
    const result = validateRunRequest({
      ...validRequest,
      flowIr: { flowId: "bot-001", nodes: [], edges: [] },
    });
    expect(result.valid).toBe(true);
  });
});

describe("No Audio Field on RunRequest (out-of-scope boundary, schema-level)", () => {
  // specs/run-endpoint "No Audio Field on RunRequest" — tasks.md 10.3/11.9.
  // The Python-side mirror (introspecting the generated Pydantic model
  // directly) lives in ../tests/test_validators.py's
  // TestNoAudioFieldOnRunRequest.

  it("rejects a request whose `input` carries an audio field — additionalProperties:false is a wall, not a convention", () => {
    const result = validateRunRequest({
      schemaVersion: "2026-01",
      flowId: "bot-001",
      version: "0.1.0",
      input: { text: "hola", audio: "base64-not-a-real-field" },
    });
    expect(result.valid).toBe(false);
  });

  it("the generated RunRequest type's `input` shape has no audio-carrying key (compile-time introspection)", () => {
    // RunRequest is a generated TS `interface` — interfaces have no
    // runtime shape, so "introspecting the generated TS type" (tasks.md
    // 10.3's literal wording) is necessarily a COMPILE-TIME check here.
    // Enforced by `tsc -p tsconfig.typecheck.json` (this package's real
    // `typecheck` script — NOT `build`, which excludes `test/` entirely;
    // see tsconfig.typecheck.json's own header comment for the gap this
    // closed). If run-request.schema.json's `input` ever gains an
    // audio-carrying property, `AssertNoAudioKey` collapses to the
    // literal error-message string type below and this line fails to
    // typecheck, catching the out-of-scope-boundary violation before any
    // runtime test would. `vitest run` alone (esbuild transpile, no type
    // checking) would NOT catch this — that is exactly why a dedicated
    // `typecheck` task exists now.
    type InputKeys = keyof RunRequest["input"];
    type AssertNoAudioKey<K extends string> = "audio" extends K
      ? "AUDIO FIELD LEAKED INTO RunRequest.input — see specs/run-endpoint 'No Audio Field on RunRequest'"
      : true;
    const assertion: AssertNoAudioKey<InputKeys> = true;
    expect(assertion).toBe(true);
  });
});

describe("validateRunResult", () => {
  it("accepts a valid success result", () => {
    const result = validateRunResult({
      schemaVersion: "2026-01",
      sessionId: "sess-1",
      status: "success",
      output: { text: "hola de vuelta" },
      traceId: "abc123",
    });
    expect(result.valid).toBe(true);
  });

  it("accepts a valid error result", () => {
    const result = validateRunResult({
      schemaVersion: "2026-01",
      sessionId: "sess-1",
      status: "error",
      error: "provider timeout",
    });
    expect(result.valid).toBe(true);
  });

  it("accepts a waiting result with awaitExternal metadata", () => {
    const result = validateRunResult({
      schemaVersion: "2026-01",
      sessionId: "sess-1",
      status: "waiting",
      output: { text: "Un agente continuará contigo." },
      awaitExternal: { token: "tok-1", reason: "human_review", nodeId: "await-1" },
    });
    expect(result.valid).toBe(true);
  });

  it("rejects an invalid status enum value", () => {
    const result = validateRunResult({
      schemaVersion: "2026-01",
      sessionId: "sess-1",
      status: "pending",
    });
    expect(result.valid).toBe(false);
  });
});

describe("pagination helpers (TS-only, hand-written, not codegen'd)", () => {
  it("has a default page size", () => {
    expect(DEFAULT_PAGE_SIZE).toBe(20);
  });

  it("builds a PageResult from items + request + total", () => {
    const result = toPageResult(["a", "b"], { page: 1, pageSize: 20 }, 2);
    expect(result).toEqual({ items: ["a", "b"], page: 1, pageSize: 20, total: 2 });
  });
});
