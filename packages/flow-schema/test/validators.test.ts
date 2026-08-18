import { describe, expect, it } from "vitest";
import {
  SCHEMA_VERSION,
  validateCanvas,
  validateFlowIr,
  validateManifest,
  validateVariables,
} from "../src/index.js";

describe("SCHEMA_VERSION", () => {
  it("is the calendar-tagged wire-format contract version", () => {
    expect(SCHEMA_VERSION).toBe("2026-01");
  });
});

describe("validateFlowIr", () => {
  const validFlowIr = {
    schemaVersion: "2026-01",
    flowId: "bot-001",
    version: "0.1.0",
    nodes: [
      { id: "n1", type: "chat_input", config: {}, outputs: ["text"] },
      {
        id: "n2",
        type: "llm",
        config: { provider: "openai", model: "gpt-4.1" },
        inputs: ["text"],
        outputs: ["response"],
      },
      { id: "n3", type: "chat_output", config: {}, inputs: ["response"] },
    ],
    edges: [
      { from: { node: "n1", port: "text" }, to: { node: "n2", port: "text" } },
      { from: { node: "n2", port: "response" }, to: { node: "n3", port: "response" } },
    ],
    policies: { timeoutMs: 30000, maxRetries: 1 },
  };

  it("accepts a valid Flow IR document (the PRD example shape)", () => {
    const result = validateFlowIr(validFlowIr);
    expect(result.valid).toBe(true);
    expect(result.errors).toBeNull();
    expect(result.data).toEqual(validFlowIr);
  });

  it("rejects a document missing required fields", () => {
    const { schemaVersion: _drop, ...missingSchemaVersion } = validFlowIr;
    const result = validateFlowIr(missingSchemaVersion);
    expect(result.valid).toBe(false);
    expect(result.errors).not.toBeNull();
    expect(result.errors?.some((e) => e.params?.missingProperty === "schemaVersion")).toBe(true);
  });

  it("rejects an unknown schemaVersion", () => {
    const result = validateFlowIr({ ...validFlowIr, schemaVersion: "1999-01" });
    expect(result.valid).toBe(false);
  });

  it("rejects additional/unexpected top-level properties", () => {
    const result = validateFlowIr({ ...validFlowIr, extra: "not allowed" });
    expect(result.valid).toBe(false);
  });

  it("accepts a Flow IR with text_response", () => {
    const result = validateFlowIr({
      schemaVersion: "2026-01",
      flowId: "bot-001",
      version: "0.1.0",
      nodes: [
        {
          id: "say",
          type: "text_response",
          config: { template: "Hola {{input}}" },
          inputs: ["text"],
          outputs: ["text"],
        },
      ],
      edges: [],
    });
    expect(result.errors).toBeNull();
    expect(result.valid).toBe(true);
  });

  it("accepts a Flow IR with await_external", () => {
    const result = validateFlowIr({
      schemaVersion: "2026-01",
      flowId: "bot-001",
      version: "0.1.0",
      nodes: [
        {
          id: "await",
          type: "await_external",
          config: { reason: "human_review", message: "Espera…" },
          inputs: ["in"],
          outputs: ["out"],
        },
      ],
      edges: [],
    });
    expect(result.errors).toBeNull();
    expect(result.valid).toBe(true);
  });

  it("accepts a 2026-02 Flow IR with set_variable/if_else/switch nodes", () => {
    const result = validateFlowIr({
      schemaVersion: "2026-02",
      flowId: "bot-001",
      version: "0.1.0",
      nodes: [
        { id: "n1", type: "chat_input", config: {}, outputs: ["text"] },
        {
          id: "n2",
          type: "switch",
          config: {
            value: { kind: "reference", ref: { source: "text" } },
            cases: [{ route: "gold", equals: "gold" }],
          },
          // flow.ir.schema.json's flowNode allOf pins switch/if_else/
          // set_variable's `inputs` to the exact const ["in"] — only
          // `outputs` varies per switch instance (materialized from cases).
          inputs: ["in"],
          outputs: ["gold", "default"],
        },
      ],
      edges: [],
    });
    expect(result.errors).toBeNull();
    expect(result.valid).toBe(true);
  });

  it("rejects a switch case route literally named \"default\" in Flow IR too", () => {
    const result = validateFlowIr({
      schemaVersion: "2026-02",
      flowId: "bot-001",
      version: "0.1.0",
      nodes: [
        {
          id: "n2",
          type: "switch",
          config: { value: { kind: "literal", value: 1 }, cases: [{ route: "default", equals: 1 }] },
          inputs: ["in"],
          outputs: ["default"],
        },
      ],
      edges: [],
    });
    expect(result.valid).toBe(false);
  });
});

describe("validateManifest", () => {
  const validManifest = {
    botId: "bot-001",
    name: "Bot Demo",
    version: "0.1.0",
    schemaVersion: "2026-01",
    runtime: { type: "standalone-python", minVersion: "0.1.0" },
    capabilities: ["llm", "chat"],
    providers: { llm: ["openai"] },
    requiredEnv: ["OPENAI_API_KEY"],
    channels: ["api", "webchat"],
  };

  it("accepts a valid manifest (the PRD example shape)", () => {
    const result = validateManifest(validManifest);
    expect(result.valid).toBe(true);
  });

  it("rejects an empty capabilities array (minItems: 1)", () => {
    const result = validateManifest({ ...validManifest, capabilities: [] });
    expect(result.valid).toBe(false);
  });

  it("rejects an invalid channel enum value", () => {
    const result = validateManifest({ ...validManifest, channels: ["sms"] });
    expect(result.valid).toBe(false);
  });
});

describe("validateVariables", () => {
  it("accepts a valid variables manifest (the PRD example shape)", () => {
    const result = validateVariables({
      schemaVersion: "2026-01",
      required: [
        { name: "OPENAI_API_KEY", type: "secret", description: "API key for OpenAI" },
      ],
    });
    expect(result.valid).toBe(true);
  });

  it("rejects an invalid variable type enum", () => {
    const result = validateVariables({
      schemaVersion: "2026-01",
      required: [{ name: "X", type: "not-a-real-type", description: "d" }],
    });
    expect(result.valid).toBe(false);
  });
});

describe("validateCanvas", () => {
  it("accepts a valid canvas document", () => {
    const result = validateCanvas({
      schemaVersion: "2026-01",
      canvasId: "c1",
      nodes: [{ id: "n1", type: "chat_input", position: { x: 0, y: 0 }, data: {} }],
      edges: [],
    });
    expect(result.valid).toBe(true);
  });

  it("rejects a node missing position", () => {
    const result = validateCanvas({
      schemaVersion: "2026-01",
      canvasId: "c1",
      nodes: [{ id: "n1", type: "chat_input", data: {} }],
      edges: [],
    });
    expect(result.valid).toBe(false);
  });

  it("accepts text_response under schemaVersion 2026-01", () => {
    const result = validateCanvas({
      schemaVersion: "2026-01",
      canvasId: "c1",
      nodes: [
        {
          id: "say",
          type: "text_response",
          position: { x: 0, y: 0 },
          data: { template: "Hola" },
        },
      ],
      edges: [],
    });
    expect(result.errors).toBeNull();
    expect(result.valid).toBe(true);
  });

  it("rejects text_response with empty template", () => {
    const result = validateCanvas({
      schemaVersion: "2026-01",
      canvasId: "c1",
      nodes: [
        {
          id: "say",
          type: "text_response",
          position: { x: 0, y: 0 },
          data: { template: "" },
        },
      ],
      edges: [],
    });
    expect(result.valid).toBe(false);
  });

  describe("state-and-branching control nodes (2026-02)", () => {
    it("accepts set_variable/if_else/switch nodes under schemaVersion 2026-02", () => {
      const result = validateCanvas({
        schemaVersion: "2026-02",
        canvasId: "c1",
        nodes: [
          {
            id: "n1",
            type: "set_variable",
            position: { x: 0, y: 0 },
            data: { name: "flag", value: { kind: "literal", value: true } },
          },
          {
            id: "n2",
            type: "if_else",
            position: { x: 200, y: 0 },
            data: { condition: { op: "is_truthy", operand: { kind: "reference", ref: { source: "text" } } } },
          },
          {
            id: "n3",
            type: "switch",
            position: { x: 400, y: 0 },
            data: {
              value: { kind: "reference", ref: { source: "variables", path: "plan" } },
              cases: [{ route: "gold", equals: "gold" }],
            },
          },
        ],
        edges: [],
      });
      expect(result.errors).toBeNull();
      expect(result.valid).toBe(true);
    });

    it("rejects a set_variable/if_else/switch node under schemaVersion 2026-01 (control nodes are 2026-02+ only)", () => {
      const result = validateCanvas({
        schemaVersion: "2026-01",
        canvasId: "c1",
        nodes: [{ id: "n1", type: "set_variable", position: { x: 0, y: 0 }, data: {} }],
        edges: [],
      });
      expect(result.valid).toBe(false);
    });

    it("rejects a switch case data.route literally named \"default\"", () => {
      const result = validateCanvas({
        schemaVersion: "2026-02",
        canvasId: "c1",
        nodes: [
          {
            id: "n1",
            type: "switch",
            position: { x: 0, y: 0 },
            data: { value: { kind: "literal", value: 1 }, cases: [{ route: "default", equals: 1 }] },
          },
        ],
        edges: [],
      });
      expect(result.valid).toBe(false);
    });

    it("rejects an if_else node whose data does not match ifElseConfig (missing condition)", () => {
      const result = validateCanvas({
        schemaVersion: "2026-02",
        canvasId: "c1",
        nodes: [{ id: "n1", type: "if_else", position: { x: 0, y: 0 }, data: {} }],
        edges: [],
      });
      expect(result.valid).toBe(false);
    });
  });
});
