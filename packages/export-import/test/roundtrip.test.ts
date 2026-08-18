import { compileCanvas, type Canvas } from "@bot-genesis/flow-schema";
import { createDefaultNodeRegistry } from "@bot-genesis/node-definitions";
import { describe, expect, it } from "vitest";

import {
  buildBundleDocuments,
  canonicalCanvasJson,
  flowIrEquivalent,
  normalizeFlowIrForCompare,
  parseBundleZip,
  serializeBundleZip,
} from "../src/index.js";

/**
 * Round-trip: Canvas → export ZIP → import parse → re-export compare.
 * Mirrors CP import (recompile + normalized IR) without the DB.
 */
describe("Canvas → export → import → export round-trip", () => {
  it("preserves canonical Canvas and normalized FlowIR without secret values", () => {
    const canvas: Canvas = {
      schemaVersion: "2026-01",
      canvasId: "roundtrip",
      nodes: [
        { id: "n1", type: "chat_input", position: { x: 0, y: 0 }, data: {} },
        {
          id: "n2",
          type: "llm",
          position: { x: 160, y: 0 },
          data: {
            schemaVersion: "2026-01",
            provider: "openai",
            model: "gpt-4.1-mini",
            apiKeyEnvVar: "OPENAI_API_KEY",
          },
        },
        { id: "n3", type: "chat_output", position: { x: 320, y: 0 }, data: {} },
      ],
      edges: [
        { id: "e1", source: "n1", sourceHandle: "text", target: "n2", targetHandle: "text" },
        { id: "e2", source: "n2", sourceHandle: "response", target: "n3", targetHandle: "response" },
      ],
    };
    const flowIr = compileCanvas(canvas, {
      flowId: "bot-rt",
      version: "0.1.0",
      registry: createDefaultNodeRegistry(),
    });

    const exported = buildBundleDocuments(canvas, flowIr, {
      botId: "bot-rt",
      name: "Roundtrip",
      version: "0.1.0",
    });
    const zip1 = serializeBundleZip(exported);
    const imported = parseBundleZip(zip1);

    // Recompile Canvas (CP import authority) and compare normalized IR.
    const recompiled = compileCanvas(imported.canvas, {
      flowId: imported.flowIr.flowId,
      version: "0.1.1",
      registry: createDefaultNodeRegistry(),
    });
    expect(flowIrEquivalent(imported.flowIr, recompiled)).toBe(true);

    const reexported = buildBundleDocuments(imported.canvas, recompiled, {
      botId: "bot-rt",
      name: "Roundtrip",
      version: "0.1.1",
    });
    expect(canonicalCanvasJson(reexported.canvas)).toBe(canonicalCanvasJson(canvas));
    expect(normalizeFlowIrForCompare(reexported.flowIr)).toEqual(normalizeFlowIrForCompare(flowIr));

    const zipText = new TextDecoder().decode(zip1);
    expect(zipText).not.toMatch(/sk-/);
    expect(JSON.stringify(reexported)).not.toMatch(/"apiKey"\s*:/);
    expect(reexported.manifest.requiredEnv).toEqual(["OPENAI_API_KEY"]);
  });
});
