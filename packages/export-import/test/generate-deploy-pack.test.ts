import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { compileCanvas, type Canvas, type FlowIr } from "@bot-genesis/flow-schema";
import { createDefaultNodeRegistry } from "@bot-genesis/node-definitions";
import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";

import { buildBundleDocuments } from "../src/bundle.js";
import {
  DEFAULT_DEPLOY_PACK_PORT,
  buildDeployPackFiles,
  serializeDeployPackZip,
  writeDeployPackDirectory,
} from "../src/generate-deploy-pack.js";

const canvas: Canvas = {
  schemaVersion: "2026-01",
  canvasId: "c1",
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

const flowIr: FlowIr = compileCanvas(canvas, {
  flowId: "bot-001",
  version: "0.1.0",
  registry: createDefaultNodeRegistry(),
});

function demoDocs() {
  return buildBundleDocuments(canvas, flowIr, {
    botId: "bot-001",
    name: "Demo Bot",
    version: "0.1.0",
  });
}

describe("buildDeployPackFiles", () => {
  it("produces bundle/ + docker-compose.yml + .env.example + README + input.example.json", () => {
    const files = buildDeployPackFiles(demoDocs());
    expect(Object.keys(files).sort()).toEqual(
      [
        "bundle/canvas.json",
        "bundle/flow.ir.json",
        "bundle/manifest.json",
        "bundle/variables.schema.json",
        "docker-compose.yml",
        ".env.example",
        "README.md",
        "input.example.json",
      ].sort(),
    );
  });

  it("docker-compose.yml references serve mode, the bundle mount and the requested port", () => {
    const files = buildDeployPackFiles(demoDocs(), { port: 9090, image: "example.test/runtime:1.2.3" });
    const compose = files["docker-compose.yml"];
    expect(compose).toContain("image: example.test/runtime:1.2.3");
    expect(compose).toContain('"9090:9090"');
    expect(compose).toContain('"serve", "/bundle", "--host", "0.0.0.0", "--port", "9090"');
    expect(compose).toContain("./bundle:/bundle:ro");
    expect(compose).toContain("healthcheck:");
    expect(compose).toContain("/ready");
  });

  it("defaults the image tag to the bundle's runtime.minVersion and the standard port", () => {
    const docs = demoDocs();
    const files = buildDeployPackFiles(docs);
    expect(files["docker-compose.yml"]).toContain(
      `ghcr.io/bot-genesis/standalone-runtime:${docs.manifest.runtime.minVersion}`,
    );
    expect(files["docker-compose.yml"]).toContain(`"${DEFAULT_DEPLOY_PACK_PORT}:${DEFAULT_DEPLOY_PACK_PORT}"`);
  });

  it(".env.example declares required variable NAMES only, never values", () => {
    const files = buildDeployPackFiles(demoDocs());
    expect(files[".env.example"]).toContain("OPENAI_API_KEY=");
    expect(files[".env.example"]).not.toMatch(/sk-/);
    expect(files[".env.example"]).toContain("Names only");
    expect(files[".env.example"]).toContain("OTEL_EXPORTER_OTLP_ENDPOINT=");
    expect(files[".env.example"]).toContain("OTEL_SERVICE_NAME=");
  });

  it("input.example.json is a valid RunRequest-shaped payload targeting the bundle's flow", () => {
    const docs = demoDocs();
    const files = buildDeployPackFiles(docs, { sampleInputText: "hola mundo" });
    const parsed = JSON.parse(files["input.example.json"]) as Record<string, unknown>;
    expect(parsed).toEqual({
      schemaVersion: docs.flowIr.schemaVersion,
      flowId: docs.flowIr.flowId,
      version: docs.flowIr.version,
      input: { text: "hola mundo" },
    });
  });

  it("README documents quick start, required env names and channels", () => {
    const files = buildDeployPackFiles(demoDocs());
    expect(files["README.md"]).toContain("docker compose up");
    expect(files["README.md"]).toContain("OPENAI_API_KEY");
    expect(files["README.md"]).toContain("/ready");
    expect(files["README.md"]).toContain("OTEL_EXPORTER_OTLP_ENDPOINT");
    expect(files["README.md"]).not.toMatch(/sk-/);
  });
});

describe("serializeDeployPackZip", () => {
  it("round-trips the same file map as a ZIP archive", () => {
    const docs = demoDocs();
    const files = buildDeployPackFiles(docs);
    const zip = serializeDeployPackZip(docs);
    const entries = unzipSync(zip);
    expect(Object.keys(entries).sort()).toEqual(Object.keys(files).sort());
    for (const [name, content] of Object.entries(files)) {
      expect(strFromU8(entries[name]!)).toBe(content);
    }
  });
});

describe("writeDeployPackDirectory", () => {
  it("writes every file, creating bundle/ as a nested subdirectory", async () => {
    const docs = demoDocs();
    const dir = await mkdtemp(join(tmpdir(), "bg-deploy-pack-"));
    await writeDeployPackDirectory(docs, dir);

    const topLevel = await readdir(dir);
    expect(topLevel.sort()).toEqual(
      ["bundle", "docker-compose.yml", ".env.example", "README.md", "input.example.json"].sort(),
    );
    const bundleFiles = await readdir(join(dir, "bundle"));
    expect(bundleFiles.sort()).toEqual(
      ["canvas.json", "flow.ir.json", "manifest.json", "variables.schema.json"].sort(),
    );
    const manifest = JSON.parse(await readFile(join(dir, "bundle", "manifest.json"), "utf8"));
    expect(manifest.botId).toBe("bot-001");
  });
});
