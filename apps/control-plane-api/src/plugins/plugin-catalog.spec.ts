import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  computePluginSignatureHmac,
  loadPluginCatalogFromEnv,
  loadPluginDirectoryMetadata,
  PluginCatalogError,
} from "./plugin-catalog.js";

const DEMO_ROOT = join(process.cwd(), "../../examples/plugins/demo-echo");
const DEMO_PUBLIC_HEX = "81dfefc6606d8341964cb7bfe916c4737d6c215bf8a658c43f9c7a5a3bf6d2e0";

describe("plugin-catalog", () => {
  it("returns empty catalog when BOT_GENESIS_PLUGIN_DIRS is unset", () => {
    expect(loadPluginCatalogFromEnv({})).toEqual([]);
  });

  it("loads demo-echo with unsigned flag", () => {
    const items = loadPluginCatalogFromEnv({
      BOT_GENESIS_PLUGIN_DIRS: DEMO_ROOT,
      BOT_GENESIS_PLUGIN_ALLOW_UNSIGNED: "1",
    });
    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "demo_echo",
          label: "Demo Echo",
          pluginId: "demo.echo",
          inputs: [{ name: "in" }],
          outputs: [{ name: "out" }],
        }),
      ]),
    );
  });

  it("loads demo-echo with Ed25519 public key", () => {
    const items = loadPluginCatalogFromEnv({
      BOT_GENESIS_PLUGIN_DIRS: DEMO_ROOT,
      BOT_GENESIS_PLUGIN_PUBLIC_KEY: DEMO_PUBLIC_HEX,
    });
    expect(items.some((item) => item.type === "demo_echo")).toBe(true);
  });

  it("rejects invalid Ed25519 signatures fail-closed", () => {
    const dir = mkdtempSync(join(tmpdir(), "bg-plugin-"));
    try {
      writeFileSync(
        join(dir, "plugin.json"),
        JSON.stringify({
          schemaVersion: "2026-01",
          id: "bad.echo",
          version: "1.0.0",
          nodes: [{ type: "bad_echo", label: "Bad", inputs: ["in"], outputs: ["out"], entry: "plugin:execute" }],
        }),
      );
      writeFileSync(join(dir, "plugin.py"), "def execute(state):\n  return state\n");
      writeFileSync(join(dir, "signature.sig"), `ed25519:${"00".repeat(64)}`);
      expect(() =>
        loadPluginDirectoryMetadata(dir, {
          publicKeyRaw: Buffer.from(DEMO_PUBLIC_HEX, "hex"),
        }),
      ).toThrow(PluginCatalogError);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("still accepts legacy HMAC signatures", () => {
    const dir = mkdtempSync(join(tmpdir(), "bg-plugin-hmac-"));
    try {
      const pluginJson = Buffer.from(
        JSON.stringify({
          schemaVersion: "2026-01",
          id: "hmac.echo",
          version: "1.0.0",
          nodes: [{ type: "hmac_echo", label: "Hmac", inputs: ["in"], outputs: ["out"], entry: "plugin:execute" }],
        }),
      );
      const moduleBytes = Buffer.from("def execute(state):\n  return state\n");
      writeFileSync(join(dir, "plugin.json"), pluginJson);
      writeFileSync(join(dir, "plugin.py"), moduleBytes);
      const key = Buffer.from("test-plugin-signing-key");
      writeFileSync(join(dir, "signature.sig"), computePluginSignatureHmac(pluginJson, moduleBytes, key));
      const items = loadPluginDirectoryMetadata(dir, { signingKey: key });
      expect(items[0]?.type).toBe("hmac_echo");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("computePluginSignatureHmac is stable for known payload", () => {
    const a = computePluginSignatureHmac(Buffer.from("{}"), Buffer.from("x"), Buffer.from("k"));
    const b = computePluginSignatureHmac(Buffer.from("{}"), Buffer.from("x"), Buffer.from("k"));
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });
});
