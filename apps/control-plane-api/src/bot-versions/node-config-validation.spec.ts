import { BASE_NODE_DEFINITIONS } from "@bot-genesis/node-definitions";
import type { FlowIr } from "@bot-genesis/flow-schema";

import { findNodeConfigViolation, NODE_CONFIG_VALIDATORS } from "./node-config-validation.js";

/** Minimal FlowIr envelope around a single node under test. */
function flowWithNode(type: string, config: Record<string, unknown>): FlowIr {
  return {
    schemaVersion: "2026-01",
    flowId: "bot-001",
    version: "0.1.0",
    nodes: [{ id: "n1", type, config }],
    edges: [],
  };
}

describe("NODE_CONFIG_VALIDATORS drift guard", () => {
  it("has exactly one entry per BASE_NODE_DEFINITIONS type", () => {
    expect(Object.keys(NODE_CONFIG_VALIDATORS).sort()).toEqual(
      BASE_NODE_DEFINITIONS.map((d) => d.type).sort(),
    );
  });

  it("maps every configContract-bearing definition to a non-null validator, and every other one to null", () => {
    for (const definition of BASE_NODE_DEFINITIONS) {
      const validator = NODE_CONFIG_VALIDATORS[definition.type];
      if (definition.configContract) {
        expect(validator).not.toBeNull();
        expect(typeof validator).toBe("function");
      } else {
        expect(validator).toBeNull();
      }
    }
  });
});

describe("findNodeConfigViolation", () => {
  it("accepts a valid llm config", () => {
    const violation = findNodeConfigViolation(
      flowWithNode("llm", { provider: "openai", model: "gpt-4.1" }),
    );
    expect(violation).toBeNull();
  });

  it("rejects an invalid llm config, naming the node id", () => {
    const violation = findNodeConfigViolation(flowWithNode("llm", { provider: "openai" }));
    expect(violation).not.toBeNull();
    expect(violation?.nodeId).toBe("n1");
    expect(violation?.nodeType).toBe("llm");
    expect(violation?.result?.valid).toBe(false);
  });

  it("accepts a valid stt config", () => {
    const violation = findNodeConfigViolation(flowWithNode("stt", { provider: "openai" }));
    expect(violation).toBeNull();
  });

  it("rejects an invalid stt config, naming the node id", () => {
    const violation = findNodeConfigViolation(flowWithNode("stt", {}));
    expect(violation).not.toBeNull();
    expect(violation?.nodeId).toBe("n1");
    expect(violation?.result?.valid).toBe(false);
  });

  it("accepts a valid tts config", () => {
    const violation = findNodeConfigViolation(
      flowWithNode("tts", { provider: "openai", model: "tts-1", voice: "alloy" }),
    );
    expect(violation).toBeNull();
  });

  it("rejects a tts config missing the REQUIRED model field, naming the node id", () => {
    const violation = findNodeConfigViolation(flowWithNode("tts", { provider: "openai", voice: "alloy" }));
    expect(violation).not.toBeNull();
    expect(violation?.nodeId).toBe("n1");
    expect(violation?.result?.valid).toBe(false);
  });

  it("accepts a valid http_tool config", () => {
    const violation = findNodeConfigViolation(
      flowWithNode("http_tool", { method: "GET", url: "https://api.example.com" }),
    );
    expect(violation).toBeNull();
  });

  it("rejects an invalid http_tool config, naming the node id", () => {
    const violation = findNodeConfigViolation(flowWithNode("http_tool", { method: "GET" }));
    expect(violation).not.toBeNull();
    expect(violation?.nodeId).toBe("n1");
    expect(violation?.result?.valid).toBe(false);
  });

  it("skips validation entirely for chat_input/chat_output nodes with arbitrary or empty config", () => {
    const flowIr: FlowIr = {
      schemaVersion: "2026-01",
      flowId: "bot-001",
      version: "0.1.0",
      nodes: [
        { id: "n1", type: "chat_input", config: {} },
        { id: "n2", type: "chat_output", config: { anything: "goes", because: "no contract" } },
      ],
      edges: [],
    };
    expect(findNodeConfigViolation(flowIr)).toBeNull();
  });

  it("injects the enclosing FlowIr.schemaVersion so a bare provider config (no schemaVersion key) is still valid", () => {
    // The canonical repo fixture shape: node.config never carries schemaVersion.
    const violation = findNodeConfigViolation(flowWithNode("llm", { provider: "openai", model: "gpt-4.1" }));
    expect(violation).toBeNull();
  });

  it("rejects an unknown node type before persist, distinguishing it from a known-but-uncontracted type", () => {
    const violation = findNodeConfigViolation(flowWithNode("smells_like_a_typo", {}));
    expect(violation).not.toBeNull();
    expect(violation?.nodeId).toBe("n1");
    expect(violation?.nodeType).toBe("smells_like_a_typo");
    expect(violation?.result).toBeNull(); // null result => unknown type, not a failed validator
  });

  it("accepts catalog plugin types when listed in extraKnownTypes", () => {
    const violation = findNodeConfigViolation(flowWithNode("demo_echo", {}), {
      extraKnownTypes: new Set(["demo_echo"]),
    });
    expect(violation).toBeNull();
  });

  it("accepts post-beta core types without a provider contract", () => {
    expect(findNodeConfigViolation(flowWithNode("text_response", { template: "hola" }))).toBeNull();
    expect(findNodeConfigViolation(flowWithNode("delay", { durationMs: 1 }))).toBeNull();
    expect(findNodeConfigViolation(flowWithNode("await_external", { reason: "review" }))).toBeNull();
  });

  it("returns null (no violation) for a flow with only valid/skippable nodes", () => {
    const flowIr: FlowIr = {
      schemaVersion: "2026-01",
      flowId: "bot-001",
      version: "0.1.0",
      nodes: [
        { id: "n1", type: "chat_input", config: {} },
        { id: "n2", type: "llm", config: { provider: "openai", model: "gpt-4.1" } },
        { id: "n3", type: "chat_output", config: {} },
      ],
      edges: [],
    };
    expect(findNodeConfigViolation(flowIr)).toBeNull();
  });
});
