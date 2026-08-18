/**
 * Vitest — deriveManifestAndVariables' whatsapp-channel env derivation
 * (whatsapp-channel change, spec "Secrets by name only": exported
 * manifests declaring the `whatsapp` channel MUST list the WhatsApp env
 * var NAMES in `requiredEnv`/`variables.required`, never values).
 */
import { compileCanvas, type Canvas, type FlowIr, type Manifest } from "@bot-genesis/flow-schema";
import { createDefaultNodeRegistry } from "@bot-genesis/node-definitions";
import { describe, expect, it } from "vitest";

import { buildDeployPackFiles } from "../src/generate-deploy-pack.js";
import { deriveManifestAndVariables } from "../src/index.js";

const WHATSAPP_ENV_NAMES = [
  "WHATSAPP_ACCESS_TOKEN",
  "WHATSAPP_APP_SECRET",
  "WHATSAPP_ENABLED",
  "WHATSAPP_PHONE_NUMBER_ID",
  "WHATSAPP_VERIFY_TOKEN",
];

const canvas: Canvas = {
  schemaVersion: "2026-01",
  canvasId: "c1",
  nodes: [
    { id: "n1", type: "chat_input", position: { x: 0, y: 0 }, data: {} },
    { id: "n2", type: "chat_output", position: { x: 160, y: 0 }, data: {} },
  ],
  edges: [{ id: "e1", source: "n1", sourceHandle: "text", target: "n2", targetHandle: "response" }],
};

const flowIr: FlowIr = compileCanvas(canvas, {
  flowId: "whatsapp-bot",
  version: "0.1.0",
  registry: createDefaultNodeRegistry(),
});

function derive(channels?: Manifest["channels"]) {
  return deriveManifestAndVariables({
    botId: "whatsapp-bot",
    name: "WhatsApp Bot",
    version: "0.1.0",
    flowIr,
    channels,
  });
}

describe("deriveManifestAndVariables — whatsapp channel", () => {
  it("does not add WhatsApp env names when the channel is absent", () => {
    const { manifest, variables } = derive(["api", "webchat"]);
    expect(manifest.requiredEnv).toEqual([]);
    expect(variables.required).toEqual([]);
  });

  it("adds all 5 WhatsApp env var NAMES (never values) when channel includes whatsapp", () => {
    const { manifest, variables } = derive(["api", "webchat", "whatsapp"]);
    expect(manifest.requiredEnv).toEqual(WHATSAPP_ENV_NAMES);
    expect(variables.required.map((item) => item.name)).toEqual(WHATSAPP_ENV_NAMES);
    for (const declaration of variables.required) {
      expect(declaration).not.toHaveProperty("value");
      expect(typeof declaration.description).toBe("string");
      expect(declaration.description.length).toBeGreaterThan(0);
    }
  });

  it("requiredEnv stays sorted and unique when merged with node-derived env names", () => {
    const canvasWithLlm: Canvas = {
      schemaVersion: "2026-01",
      canvasId: "c1",
      nodes: [
        { id: "n1", type: "chat_input", position: { x: 0, y: 0 }, data: {} },
        {
          id: "n2",
          type: "llm",
          position: { x: 160, y: 0 },
          data: { schemaVersion: "2026-01", provider: "openai", model: "gpt-4.1-mini", apiKeyEnvVar: "OPENAI_API_KEY" },
        },
        { id: "n3", type: "chat_output", position: { x: 320, y: 0 }, data: {} },
      ],
      edges: [
        { id: "e1", source: "n1", sourceHandle: "text", target: "n2", targetHandle: "text" },
        { id: "e2", source: "n2", sourceHandle: "response", target: "n3", targetHandle: "response" },
      ],
    };
    const flowIrWithLlm = compileCanvas(canvasWithLlm, {
      flowId: "whatsapp-bot",
      version: "0.1.0",
      registry: createDefaultNodeRegistry(),
    });
    const { manifest } = deriveManifestAndVariables({
      botId: "whatsapp-bot",
      name: "WhatsApp Bot",
      version: "0.1.0",
      flowIr: flowIrWithLlm,
      channels: ["whatsapp"],
    });
    const expected = [...WHATSAPP_ENV_NAMES, "OPENAI_API_KEY"].sort((a, b) => a.localeCompare(b));
    expect(manifest.requiredEnv).toEqual(expected);
  });

  it("flows through to the deploy pack's .env.example and README", () => {
    const { manifest, variables } = derive(["api", "webchat", "whatsapp"]);
    const files = buildDeployPackFiles({ canvas, flowIr, manifest, variables });
    for (const name of WHATSAPP_ENV_NAMES) {
      expect(files[".env.example"]).toContain(`${name}=`);
    }
    expect(files[".env.example"]).not.toMatch(/WHATSAPP_[A-Z_]+=.+/);
    expect(files["README.md"]).toContain("/webhooks/whatsapp");
  });
});
