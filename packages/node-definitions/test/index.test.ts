import { describe, expect, it } from "vitest";
import {
  BASE_NODE_DEFINITIONS,
  NodeRegistry,
  createDefaultNodeRegistry,
  definitionsFromPluginCatalog,
} from "../src/index.js";

describe("BASE_NODE_DEFINITIONS", () => {
  it("includes the 6 PRD prompt-maestro node kinds", () => {
    const types = BASE_NODE_DEFINITIONS.map((d) => d.type);
    expect(types).toEqual(
      expect.arrayContaining(["chat_input", "llm", "stt", "tts", "http_tool", "chat_output"]),
    );
  });

  it("includes text_response, delay/fork/merge/loop/subflow, branching, and rag_retrieve", () => {
    const types = BASE_NODE_DEFINITIONS.map((d) => d.type);
    expect(types).toEqual(
      expect.arrayContaining([
        "text_response",
        "await_external",
        "rag_retrieve",
        "delay",
        "fork",
        "merge",
        "loop",
        "subflow",
        "set_variable",
        "if_else",
        "switch",
      ]),
    );
    expect(types).toEqual(expect.arrayContaining(["channel_response"]));
    expect(types).toHaveLength(18);
  });

  it("gives text_response its output category, ports and configForm", () => {
    const registry = createDefaultNodeRegistry();
    const textResponse = registry.get("text_response")!;
    expect(textResponse.category).toBe("output");
    expect(textResponse.inputs.map((p) => p.name)).toEqual(["text"]);
    expect(textResponse.outputs.map((p) => p.name)).toEqual(["text"]);
    expect(textResponse.configForm).toBe("text-response");
  });

  it("gives each control node its logic category, stable ports and configForm", () => {
    const registry = createDefaultNodeRegistry();

    const setVariable = registry.get("set_variable")!;
    expect(setVariable.category).toBe("logic");
    expect(setVariable.inputs.map((p) => p.name)).toEqual(["in"]);
    expect(setVariable.outputs.map((p) => p.name)).toEqual(["out"]);
    expect(setVariable.configForm).toBe("set-variable");

    const ifElse = registry.get("if_else")!;
    expect(ifElse.category).toBe("logic");
    expect(ifElse.inputs.map((p) => p.name)).toEqual(["in"]);
    expect(ifElse.outputs.map((p) => p.name)).toEqual(["true", "false"]);
    expect(ifElse.configForm).toBe("condition");

    const switchNode = registry.get("switch")!;
    expect(switchNode.category).toBe("logic");
    expect(switchNode.inputs.map((p) => p.name)).toEqual(["in"]);
    // Static registry entry only carries the always-present fallback port;
    // per-instance case routes are materialized dynamically by the canvas
    // compiler/Studio from each switch node's own `data.cases`.
    expect(switchNode.outputs.map((p) => p.name)).toEqual(["default"]);
    expect(switchNode.configForm).toBe("switch");
  });
});

describe("NodeRegistry", () => {
  it("registers and retrieves a node definition", () => {
    const registry = new NodeRegistry();
    registry.register(BASE_NODE_DEFINITIONS[0]);
    expect(registry.get("chat_input")).toEqual(BASE_NODE_DEFINITIONS[0]);
    expect(registry.has("chat_input")).toBe(true);
    expect(registry.has("unknown")).toBe(false);
  });

  it("throws on duplicate registration", () => {
    const registry = new NodeRegistry();
    registry.register(BASE_NODE_DEFINITIONS[0]);
    expect(() => registry.register(BASE_NODE_DEFINITIONS[0])).toThrow(/already registered/);
  });
});

describe("createDefaultNodeRegistry", () => {
  it("pre-populates a registry with all base node definitions", () => {
    const registry = createDefaultNodeRegistry();
    expect(registry.list()).toHaveLength(BASE_NODE_DEFINITIONS.length);
    expect(registry.get("llm")?.configContract).toContain("LlmProviderConfig");
  });

  it("merges plugin catalog definitions as category plugin", () => {
    const extras = definitionsFromPluginCatalog([
      {
        type: "demo_echo",
        label: "Demo Echo",
        inputs: [{ name: "in" }],
        outputs: [{ name: "out" }],
        pluginId: "demo.echo",
      },
    ]);
    const registry = createDefaultNodeRegistry(extras);
    expect(registry.get("demo_echo")?.category).toBe("plugin");
    expect(registry.get("demo_echo")?.label).toBe("Demo Echo");
    expect(registry.list()).toHaveLength(BASE_NODE_DEFINITIONS.length + 1);
  });
});
