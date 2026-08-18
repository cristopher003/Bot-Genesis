import { describe, expect, it } from "vitest";

import { BUNDLE_FILENAMES, buildBundleDocuments, deriveManifestAndVariables } from "../src/index.js";
import type { Canvas, FlowIr } from "../src/index.js";

describe("export-import public API", () => {
  it("exposes the four canonical filenames and name-only env derivation", () => {
    expect(BUNDLE_FILENAMES).toEqual([
      "canvas.json",
      "flow.ir.json",
      "manifest.json",
      "variables.schema.json",
    ]);

    const canvas: Canvas = {
      schemaVersion: "2026-01",
      canvasId: "c1",
      nodes: [{ id: "n1", type: "chat_input", position: { x: 0, y: 0 }, data: {} }],
      edges: [],
    };
    const flowIr: FlowIr = {
      schemaVersion: "2026-01",
      flowId: "bot-001",
      version: "0.1.0",
      nodes: [{ id: "n1", type: "chat_input", config: {}, outputs: ["text"] }],
      edges: [],
    };

    const { manifest, variables } = deriveManifestAndVariables({
      botId: "bot-001",
      name: "Bot Demo",
      version: "0.1.0",
      flowIr,
    });
    expect(manifest.requiredEnv).toEqual([]);
    expect(variables.required).toEqual([]);

    const docs = buildBundleDocuments(canvas, flowIr, {
      botId: "bot-001",
      name: "Bot Demo",
      version: "0.1.0",
    });
    expect(docs.manifest.botId).toBe("bot-001");
  });
});
