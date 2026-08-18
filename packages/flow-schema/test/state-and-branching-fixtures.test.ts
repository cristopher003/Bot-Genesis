/**
 * test/state-and-branching-fixtures.test.ts — schema-level determinism gate
 * for the checked-in canvas/flow.ir fixtures under
 * `test/fixtures/state-and-branching/` (tasks.md 1.1: "Definir ... fixtures
 * válidos/inválidos"). The Python counterpart
 * (flow-executor/tests/test_fixtures_state_and_branching.py) loads the SAME
 * `valid-*.flow.ir.json` files to prove runtime determinism end-to-end —
 * one fixture set, exercised by both language stacks.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createDefaultNodeRegistry } from "../../node-definitions/src/index.js";
import { CanvasCompilerError, compileCanvas, validateFlowIr } from "../src/index.js";

const FIXTURES_DIR = path.join(__dirname, "fixtures", "state-and-branching");
const registry = createDefaultNodeRegistry();

function readJson(fileName: string): unknown {
  return JSON.parse(readFileSync(path.join(FIXTURES_DIR, fileName), "utf-8"));
}

const VALID_NAMES = ["valid-if-else", "valid-switch", "valid-set-variable"];
const INVALID_CANVAS_FILES = readdirSync(FIXTURES_DIR).filter((f) => f.startsWith("invalid-") && f.endsWith(".canvas.json"));

describe("state-and-branching fixtures", () => {
  it("has at least one invalid fixture (sanity: the glob below isn't silently matching zero files)", () => {
    expect(INVALID_CANVAS_FILES.length).toBeGreaterThanOrEqual(4);
  });

  describe.each(VALID_NAMES)("%s", (name) => {
    it("compiles the canvas fixture deterministically to the checked-in flow.ir fixture", () => {
      const canvas = readJson(`${name}.canvas.json`);
      const options = { flowId: `fixture-${name}`, version: "0.1.0", registry };
      const first = compileCanvas(canvas as never, options);
      const second = compileCanvas(canvas as never, options);
      // Determinism: compiling the SAME canvas twice must yield byte-for-byte
      // identical FlowIR — no ambient ordering/randomness (design.md's core
      // state-and-branching determinism requirement).
      expect(first).toEqual(second);

      const golden = readJson(`${name}.flow.ir.json`);
      expect(first).toEqual(golden);
    });

    it("the checked-in flow.ir fixture itself passes schema validation", () => {
      const golden = readJson(`${name}.flow.ir.json`);
      const result = validateFlowIr(golden);
      expect(result.errors).toBeNull();
      expect(result.valid).toBe(true);
    });
  });

  describe.each(INVALID_CANVAS_FILES)("%s", (fileName) => {
    it("is rejected by compileCanvas", () => {
      const canvas = readJson(fileName);
      expect(() => compileCanvas(canvas as never, { flowId: "fixture-invalid", version: "0.1.0", registry })).toThrow(
        CanvasCompilerError,
      );
    });
  });
});
