import { describe, expect, it } from "vitest";
import { createDefaultNodeRegistry } from "../../node-definitions/src/index.js";

import type { CanvasNodeRegistry } from "../src/index.js";
import { CanvasCompilerError, compileCanvas, computeNodeOutputs, getCanvasDiagnostics } from "../src/index.js";

const registry = createDefaultNodeRegistry();
const base = {
  schemaVersion: "2026-01" as const,
  canvasId: "canvas-1",
  nodes: [
    { id: "input", type: "chat_input", position: { x: 0, y: 0 }, data: {} },
    { id: "llm", type: "llm", position: { x: 200, y: 0 }, data: { provider: "openai", model: "gpt-4.1" } },
    { id: "output", type: "chat_output", position: { x: 400, y: 0 }, data: {} },
  ],
  edges: [
    { id: "input-llm", source: "input", sourceHandle: "text", target: "llm", targetHandle: "text" },
    { id: "llm-output", source: "llm", sourceHandle: "response", target: "output", targetHandle: "response" },
  ],
};

describe("compileCanvas", () => {
  it("compiles a linear canvas deterministically", () => {
    const options = { flowId: "bot-1", version: "0.0.0", registry };
    expect(compileCanvas(base, options)).toEqual(compileCanvas(base, options));
  });

  it("preserves the six base node types and configuration", () => {
    // http_tool's ports are dataType "object", incompatible with every other
    // base node's text/audio ports — it cannot join the input->llm->output
    // chain in one connected graph without a port mismatch. compileCanvas
    // requires exactly one entry node per canvas, so each extra type is
    // exercised as its own single-node canvas (still a valid entry-of-one)
    // rather than force-wired into an artificial combined chain.
    expect(compileCanvas(base, { flowId: "bot-1", version: "0.0.0", registry }).nodes).toHaveLength(3);

    const extras = [
      { id: "http", type: "http_tool", position: { x: 0, y: 100 }, data: { url: "https://example.com" } },
      { id: "stt", type: "stt", position: { x: 0, y: 200 }, data: { provider: "openai", model: "whisper-1" } },
      { id: "tts", type: "tts", position: { x: 0, y: 300 }, data: { provider: "openai", model: "tts-1" } },
    ];
    for (const node of extras) {
      const canvas = { ...base, nodes: [node], edges: [] };
      const compiled = compileCanvas(canvas, { flowId: "bot-1", version: "0.0.0", registry });
      expect(compiled.nodes).toEqual([
        expect.objectContaining({ id: node.id, type: node.type, config: node.data }),
      ]);
    }
  });

  it("rejects incompatible or missing ports", () => {
    const canvas = { ...base, edges: [{ id: "bad", source: "input", sourceHandle: "text", target: "output", targetHandle: "missing" }] };
    expect(() => compileCanvas(canvas, { flowId: "bot-1", version: "0.0.0", registry })).toThrow(CanvasCompilerError);
  });

  describe("fan-out rejection", () => {
    it("rejects reusing one output port across two edges", () => {
      // input.text is a single output port; wiring it to both llm AND
      // output in parallel is the direct "does one port fan out" case.
      const canvas = {
        ...base,
        nodes: [...base.nodes, { id: "output2", type: "chat_output", position: { x: 400, y: 200 }, data: {} }],
        edges: [
          ...base.edges,
          { id: "input-output2", source: "input", sourceHandle: "text", target: "output2", targetHandle: "response" },
        ],
      };
      expect(() => compileCanvas(canvas, { flowId: "bot-1", version: "0.0.0", registry })).toThrow(
        /connected more than once/,
      );
    });

    it("rejects a non-branch node with two distinct output ports both connected", () => {
      // None of the 9 registered node types has >1 non-branch output port
      // today, so this exercises the defense-in-depth guard (canvas-
      // compiler.ts's second fan-out check) with a synthetic registry
      // entry — parallel fan-out via two DIFFERENT ports must be rejected
      // exactly like reusing one port would be.
      const fakeRegistry: CanvasNodeRegistry = {
        get: (type) =>
          type === "multi_out"
            ? { type: "multi_out", inputs: [], outputs: [{ name: "a" }, { name: "b" }] }
            : registry.get(type),
      };
      const canvas = {
        ...base,
        nodes: [
          { id: "src", type: "multi_out", position: { x: 0, y: 0 }, data: {} },
          { id: "output", type: "chat_output", position: { x: 200, y: 0 }, data: {} },
          { id: "output2", type: "chat_output", position: { x: 200, y: 100 }, data: {} },
        ],
        edges: [
          { id: "e1", source: "src", sourceHandle: "a", target: "output", targetHandle: "response" },
          { id: "e2", source: "src", sourceHandle: "b", target: "output2", targetHandle: "response" },
        ],
      };
      expect(() => compileCanvas(canvas, { flowId: "bot-1", version: "0.0.0", registry: fakeRegistry })).toThrow(
        /fans out/,
      );
    });
  });

  describe("cycle rejection", () => {
    it("rejects a canvas whose edges form a cycle", () => {
      const canvas = {
        ...base,
        nodes: [
          { id: "n1", type: "set_variable", position: { x: 0, y: 0 }, data: { name: "x", value: { kind: "literal", value: 1 } } },
          { id: "n2", type: "set_variable", position: { x: 200, y: 0 }, data: { name: "y", value: { kind: "literal", value: 2 } } },
        ],
        edges: [
          { id: "e1", source: "n1", sourceHandle: "out", target: "n2", targetHandle: "in" },
          { id: "e2", source: "n2", sourceHandle: "out", target: "n1", targetHandle: "in" },
        ],
      };
      expect(() => compileCanvas(canvas, { flowId: "bot-1", version: "0.0.0", registry })).toThrow(CanvasCompilerError);
    });
  });

  describe("if_else routing", () => {
    const ifElseCanvas = {
      ...base,
      nodes: [
        { id: "input", type: "chat_input", position: { x: 0, y: 0 }, data: {} },
        {
          id: "branch",
          type: "if_else",
          position: { x: 200, y: 0 },
          data: { condition: { op: "is_truthy", operand: { kind: "reference", ref: { source: "text" } } } },
        },
        { id: "output_true", type: "chat_output", position: { x: 400, y: 0 }, data: {} },
        { id: "output_false", type: "chat_output", position: { x: 400, y: 100 }, data: {} },
      ],
      edges: [
        { id: "input-branch", source: "input", sourceHandle: "text", target: "branch", targetHandle: "in" },
        { id: "true-out", source: "branch", sourceHandle: "true", target: "output_true", targetHandle: "response" },
        { id: "false-out", source: "branch", sourceHandle: "false", target: "output_false", targetHandle: "response" },
      ],
    };

    it("compiles when both true and false routes are connected", () => {
      const flowIr = compileCanvas(ifElseCanvas, { flowId: "bot-1", version: "0.0.0", registry });
      const branchNode = flowIr.nodes.find((node) => node.id === "branch")!;
      expect(branchNode.outputs).toEqual(["true", "false"]);
      expect(flowIr.edges).toEqual(
        expect.arrayContaining([
          { from: { node: "branch", port: "true" }, to: { node: "output_true", port: "response" } },
          { from: { node: "branch", port: "false" }, to: { node: "output_false", port: "response" } },
        ]),
      );
    });

    it("rejects an if_else node missing one of its two routes", () => {
      // Drops both the "false" edge AND its now-orphaned target node —
      // otherwise a disconnected `output_false` would ALSO be a second
      // entry node, masking the missing-route error behind an unrelated
      // "exactly one entry" one.
      const canvas = {
        ...ifElseCanvas,
        nodes: ifElseCanvas.nodes.filter((node) => node.id !== "output_false"),
        edges: ifElseCanvas.edges.filter((edge) => edge.id !== "false-out"),
      };
      expect(() => compileCanvas(canvas, { flowId: "bot-1", version: "0.0.0", registry })).toThrow(
        /must connect every route; missing: false/,
      );
    });
  });

  describe("switch dynamic outputs", () => {
    function switchCanvas(cases: Array<{ route: string; equals: unknown }>) {
      // Case output-node ids are index-based (not `out_${route}`) so two
      // cases sharing the same (invalid) route name — the duplicate-route
      // scenario this helper is also used to build — don't ALSO collide as
      // duplicate canvas node ids, which would mask the switch-specific
      // duplicate-route error behind an unrelated DUPLICATE_NODE one.
      return {
        ...base,
        nodes: [
          { id: "input", type: "chat_input", position: { x: 0, y: 0 }, data: {} },
          {
            id: "sw",
            type: "switch",
            position: { x: 200, y: 0 },
            data: { value: { kind: "reference", ref: { source: "text" } }, cases },
          },
          ...cases.map((c, i) => ({
            id: `case_out_${i}`,
            type: "chat_output",
            position: { x: 400, y: i * 100 },
            data: {},
          })),
          { id: "default_out", type: "chat_output", position: { x: 400, y: cases.length * 100 }, data: {} },
        ],
        edges: [
          { id: "input-sw", source: "input", sourceHandle: "text", target: "sw", targetHandle: "in" },
          ...cases.map((c, i) => ({
            id: `sw-case-${i}`,
            source: "sw",
            sourceHandle: c.route,
            target: `case_out_${i}`,
            targetHandle: "response",
          })),
          { id: "sw-default", source: "sw", sourceHandle: "default", target: "default_out", targetHandle: "response" },
        ],
      };
    }

    it("materializes one output port per case plus the implicit default port", () => {
      const canvas = switchCanvas([
        { route: "gold", equals: "gold" },
        { route: "silver", equals: "silver" },
      ]);
      const flowIr = compileCanvas(canvas, { flowId: "bot-1", version: "0.0.0", registry });
      const switchNode = flowIr.nodes.find((node) => node.id === "sw")!;
      expect(switchNode.outputs).toEqual(["gold", "silver", "default"]);
    });

    it("computeNodeOutputs is the exact function compileCanvas uses (Studio's dynamic-handle source of truth)", () => {
      const definition = registry.get("switch")!;
      const node = {
        id: "sw",
        type: "switch",
        position: { x: 0, y: 0 },
        data: { value: { kind: "literal", value: 1 }, cases: [{ route: "a", equals: 1 }] },
      };
      expect(computeNodeOutputs(node, definition)).toEqual([{ name: "a" }, { name: "default" }]);
    });

    it("rejects a switch node whose cases are missing the default route", () => {
      const canvas = switchCanvas([{ route: "gold", equals: "gold" }]);
      const missingDefault = {
        ...canvas,
        // Drop the now-orphaned `default_out` node too — see the if_else
        // equivalent test's comment for why (an extra entry node would
        // otherwise mask the missing-route error).
        nodes: canvas.nodes.filter((node) => node.id !== "default_out"),
        edges: canvas.edges.filter((edge) => edge.id !== "sw-default"),
      };
      expect(() => compileCanvas(missingDefault, { flowId: "bot-1", version: "0.0.0", registry })).toThrow(
        /must connect every route; missing: default/,
      );
    });

    it("rejects duplicate case route names", () => {
      const canvas = switchCanvas([
        { route: "gold", equals: "gold" },
        { route: "gold", equals: "silver" },
      ]);
      expect(() => compileCanvas(canvas, { flowId: "bot-1", version: "0.0.0", registry })).toThrow(
        /missing or duplicate routes/,
      );
    });

    it('rejects a case route literally named "default" (reserved for the implicit fallback)', () => {
      const canvas = switchCanvas([{ route: "default", equals: "gold" }]);
      expect(() => compileCanvas(canvas, { flowId: "bot-1", version: "0.0.0", registry })).toThrow(
        /cannot declare a case route named "default"/,
      );
    });
  });

  it("compiles fork+delay+merge with barrier topology", () => {
    const canvas = {
      schemaVersion: "2026-02" as const,
      canvasId: "fork-merge",
      nodes: [
        { id: "input", type: "chat_input", position: { x: 0, y: 0 }, data: {} },
        { id: "fork", type: "fork", position: { x: 100, y: 0 }, data: { branches: ["a", "b"] } },
        { id: "da", type: "delay", position: { x: 200, y: -40 }, data: { durationMs: 10 } },
        { id: "db", type: "delay", position: { x: 200, y: 40 }, data: { durationMs: 10 } },
        {
          id: "merge",
          type: "merge",
          position: { x: 300, y: 0 },
          data: { expectedInputs: ["a", "b"], mode: "all" },
        },
        { id: "output", type: "chat_output", position: { x: 400, y: 0 }, data: {} },
      ],
      edges: [
        { id: "e1", source: "input", sourceHandle: "text", target: "fork", targetHandle: "in" },
        { id: "e2", source: "fork", sourceHandle: "a", target: "da", targetHandle: "in" },
        { id: "e3", source: "fork", sourceHandle: "b", target: "db", targetHandle: "in" },
        { id: "e4", source: "da", sourceHandle: "out", target: "merge", targetHandle: "a" },
        { id: "e5", source: "db", sourceHandle: "out", target: "merge", targetHandle: "b" },
        { id: "e6", source: "merge", sourceHandle: "out", target: "output", targetHandle: "response" },
      ],
    };
    const compiled = compileCanvas(canvas, { flowId: "bot-1", version: "0.0.0", registry });
    expect(compiled.nodes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "fork", outputs: ["a", "b"] }),
        expect.objectContaining({ id: "merge", inputs: ["a", "b"], outputs: ["out"] }),
      ]),
    );
  });

  it("compiles text_response preserving template config", () => {
    const canvas = {
      schemaVersion: "2026-01" as const,
      canvasId: "text-response",
      nodes: [
        { id: "input", type: "chat_input", position: { x: 0, y: 0 }, data: {} },
        {
          id: "say",
          type: "text_response",
          position: { x: 200, y: 0 },
          data: { template: "Hola {{input}}" },
        },
        { id: "output", type: "chat_output", position: { x: 400, y: 0 }, data: {} },
      ],
      edges: [
        {
          id: "e1",
          source: "input",
          sourceHandle: "text",
          target: "say",
          targetHandle: "text",
        },
        {
          id: "e2",
          source: "say",
          sourceHandle: "text",
          target: "output",
          targetHandle: "response",
        },
      ],
    };
    const compiled = compileCanvas(canvas, { flowId: "bot-1", version: "0.0.0", registry });
    expect(compiled.nodes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "say",
          type: "text_response",
          config: { template: "Hola {{input}}" },
          inputs: ["text"],
          outputs: ["text"],
        }),
      ]),
    );
  });

  describe("getCanvasDiagnostics", () => {
    it("returns an empty array for a valid canvas", () => {
      expect(getCanvasDiagnostics(base, { flowId: "bot-1", version: "0.0.0", registry })).toEqual([]);
    });

    it("returns a diagnostic instead of throwing for an invalid canvas", () => {
      const canvas = { ...base, edges: [{ id: "bad", source: "input", sourceHandle: "text", target: "output", targetHandle: "missing" }] };
      const diagnostics = getCanvasDiagnostics(canvas, { flowId: "bot-1", version: "0.0.0", registry });
      expect(diagnostics).toHaveLength(1);
      expect(diagnostics[0]).toMatchObject({ code: "INVALID_EDGE", edgeId: "bad" });
    });
  });
});
