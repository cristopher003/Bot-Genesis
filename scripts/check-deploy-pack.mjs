#!/usr/bin/env node
/**
 * Optional beta-gate helper: parse an on-disk bundle, build deploy-pack files,
 * and assert the expected sidecars exist.
 */
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const exportImport = pathToFileURL(join(root, "packages/export-import/dist/index.js")).href;
const { buildDeployPackFiles, parseBundleDirectory } = await import(exportImport);

const bundleDir = resolve(process.argv[2] || join(root, "examples/exported-bot"));
const docs = await parseBundleDirectory(bundleDir);
const files = buildDeployPackFiles(docs);

const required = [
  "bundle/manifest.json",
  "bundle/flow.ir.json",
  "bundle/canvas.json",
  "bundle/variables.schema.json",
  "docker-compose.yml",
  ".env.example",
  "README.md",
  "input.example.json",
];

for (const key of required) {
  if (!(key in files)) {
    console.error("missing deploy-pack file:", key);
    process.exit(1);
  }
}

const compose = files["docker-compose.yml"];
if (!compose.includes('"serve"') || !compose.includes("healthcheck:")) {
  console.error("docker-compose.yml missing serve/healthcheck");
  process.exit(1);
}

console.log(`deploy-pack sidecars ok (${Object.keys(files).length} files) for ${docs.manifest.botId}`);
