/**
 * Metadata-only plugin catalog loader for Control Plane.
 * Mirrors flow_executor.plugins env/signing rules without executing Python.
 * Supports Ed25519 (preferred) and legacy HMAC-SHA256.
 */

import { createHmac, createPublicKey, timingSafeEqual, verify as cryptoVerify } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

import type { PluginCatalogItem } from "@bot-genesis/node-definitions";

export const ENV_PLUGIN_DIRS = "BOT_GENESIS_PLUGIN_DIRS";
export const ENV_SIGNING_KEY = "BOT_GENESIS_PLUGIN_SIGNING_KEY";
export const ENV_PUBLIC_KEY = "BOT_GENESIS_PLUGIN_PUBLIC_KEY";
export const ENV_ALLOW_UNSIGNED = "BOT_GENESIS_PLUGIN_ALLOW_UNSIGNED";

const PLUGIN_MANIFEST_NAME = "plugin.json";
const PLUGIN_SIGNATURE_NAME = "signature.sig";
const PLUGIN_MODULE_CANDIDATES = ["plugin.py", "__init__.py"] as const;
const ED25519_PREFIX = "ed25519:";

export class PluginCatalogError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PluginCatalogError";
  }
}

export function canonicalPluginPayload(pluginJsonBytes: Buffer, moduleBytes: Buffer): Buffer {
  return Buffer.concat([pluginJsonBytes, Buffer.from("\n"), moduleBytes]);
}

export function computePluginSignatureHmac(
  pluginJsonBytes: Buffer,
  moduleBytes: Buffer,
  signingKey: Buffer,
): string {
  return createHmac("sha256", signingKey)
    .update(canonicalPluginPayload(pluginJsonBytes, moduleBytes))
    .digest("hex");
}

/** @deprecated Use computePluginSignatureHmac — kept for callers/tests. */
export function computePluginSignature(
  pluginJsonBytes: Buffer,
  moduleBytes: Buffer,
  signingKey: Buffer,
): string {
  return computePluginSignatureHmac(pluginJsonBytes, moduleBytes, signingKey);
}

export function parseEd25519PublicKeyHex(raw: string): Buffer {
  let text = raw.trim().toLowerCase();
  if (text.startsWith("0x")) text = text.slice(2);
  if (!/^[0-9a-f]+$/.test(text) || text.length !== 64) {
    throw new PluginCatalogError(
      `${ENV_PUBLIC_KEY} must be hex-encoded 32-byte Ed25519 public key`,
    );
  }
  return Buffer.from(text, "hex");
}

/**
 * Build a KeyObject for raw 32-byte Ed25519 public keys via SPKI DER prefix.
 * SPKI for Ed25519 = 12-byte OID header + 32-byte key.
 */
function ed25519PublicKeyObject(raw32: Buffer) {
  const spkiPrefix = Buffer.from("302a300506032b6570032100", "hex");
  return createPublicKey({
    key: Buffer.concat([spkiPrefix, raw32]),
    format: "der",
    type: "spki",
  });
}

export function verifyPluginSignature(
  pluginJsonBytes: Buffer,
  moduleBytes: Buffer,
  signatureText: string,
  options: { signingKey?: Buffer; publicKeyRaw?: Buffer } = {},
): void {
  const raw = signatureText.trim();
  const lowered = raw.toLowerCase();
  const payload = canonicalPluginPayload(pluginJsonBytes, moduleBytes);

  if (lowered.startsWith(ED25519_PREFIX)) {
    if (!options.publicKeyRaw) {
      throw new PluginCatalogError(`Ed25519 signature requires ${ENV_PUBLIC_KEY} to be configured`);
    }
    const sigHex = lowered.slice(ED25519_PREFIX.length);
    let signature: Buffer;
    try {
      signature = Buffer.from(sigHex, "hex");
    } catch {
      throw new PluginCatalogError("invalid Ed25519 signature hex");
    }
    if (signature.length !== 64) {
      throw new PluginCatalogError("invalid Ed25519 signature length");
    }
    const keyObject = ed25519PublicKeyObject(options.publicKeyRaw);
    const ok = cryptoVerify(null, payload, keyObject, signature);
    if (!ok) {
      throw new PluginCatalogError("plugin signature verification failed");
    }
    return;
  }

  if (!options.signingKey) {
    throw new PluginCatalogError(`HMAC signature requires ${ENV_SIGNING_KEY} to be configured`);
  }
  const expected = computePluginSignatureHmac(pluginJsonBytes, moduleBytes, options.signingKey);
  const actual = lowered;
  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(actual, "utf8");
  if (expectedBuf.length !== actualBuf.length || !timingSafeEqual(expectedBuf, actualBuf)) {
    throw new PluginCatalogError("plugin signature verification failed");
  }
}

function resolveModulePath(directory: string, entry: string): string {
  const [moduleName, attr] = entry.split(":");
  if (!moduleName || !attr) {
    throw new PluginCatalogError(`invalid entry ${JSON.stringify(entry)}; expected 'module:attr'`);
  }
  if (moduleName === "plugin") {
    for (const candidate of PLUGIN_MODULE_CANDIDATES) {
      const path = join(directory, candidate);
      try {
        if (statSync(path).isFile()) return path;
      } catch {
        /* try next */
      }
    }
    throw new PluginCatalogError(`plugin module not found in ${directory}`);
  }
  const path = join(directory, `${moduleName}.py`);
  try {
    if (statSync(path).isFile()) return path;
  } catch {
    /* fall through */
  }
  throw new PluginCatalogError(`plugin module ${path} not found`);
}

function asStringArray(value: unknown, field: string): string[] {
  if (!Array.isArray(value)) {
    throw new PluginCatalogError(`${field} must be an array`);
  }
  return value.map((item) => {
    if (typeof item !== "string" || !item) {
      throw new PluginCatalogError(`${field} entries must be non-empty strings`);
    }
    return item;
  });
}

export function iterPluginDirectories(roots: string[]): string[] {
  const found: string[] = [];
  for (const root of roots) {
    const resolved = resolve(root);
    let rootStat;
    try {
      rootStat = statSync(resolved);
    } catch {
      throw new PluginCatalogError(`plugin path does not exist: ${resolved}`);
    }
    const manifestPath = join(resolved, PLUGIN_MANIFEST_NAME);
    try {
      if (statSync(manifestPath).isFile()) {
        found.push(resolved);
        continue;
      }
    } catch {
      /* not a single-plugin dir */
    }
    if (!rootStat.isDirectory()) {
      throw new PluginCatalogError(`plugin path is not a directory: ${resolved}`);
    }
    for (const childName of readdirSync(resolved).sort()) {
      const child = join(resolved, childName);
      try {
        if (!statSync(child).isDirectory()) continue;
        if (statSync(join(child, PLUGIN_MANIFEST_NAME)).isFile()) {
          found.push(child);
        }
      } catch {
        /* skip */
      }
    }
  }
  return found;
}

export function loadPluginDirectoryMetadata(
  directory: string,
  options: { signingKey?: Buffer; publicKeyRaw?: Buffer; allowUnsigned?: boolean } = {},
): PluginCatalogItem[] {
  const path = resolve(directory);
  const manifestPath = join(path, PLUGIN_MANIFEST_NAME);
  let pluginJsonBytes: Buffer;
  try {
    pluginJsonBytes = readFileSync(manifestPath);
  } catch {
    throw new PluginCatalogError(`missing ${PLUGIN_MANIFEST_NAME} in ${path}`);
  }

  let manifest: unknown;
  try {
    manifest = JSON.parse(pluginJsonBytes.toString("utf8"));
  } catch (error) {
    throw new PluginCatalogError(
      `invalid plugin.json: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    throw new PluginCatalogError("plugin.json must be an object");
  }
  const record = manifest as Record<string, unknown>;
  const nodes = record.nodes;
  if (!Array.isArray(nodes) || nodes.length === 0) {
    throw new PluginCatalogError("plugin.json.nodes must be a non-empty array");
  }

  const first = nodes[0];
  if (!first || typeof first !== "object" || Array.isArray(first)) {
    throw new PluginCatalogError("each nodes[] entry must be an object");
  }
  const firstEntry = (first as Record<string, unknown>).entry;
  if (typeof firstEntry !== "string" || !firstEntry.includes(":")) {
    throw new PluginCatalogError("nodes[].entry must be 'module:attr'");
  }
  const modulePath = resolveModulePath(path, firstEntry);
  const moduleBytes = readFileSync(modulePath);
  const sigPath = join(path, PLUGIN_SIGNATURE_NAME);
  const requireSignature = Boolean(options.signingKey || options.publicKeyRaw);
  if (requireSignature) {
    let signatureText: string;
    try {
      signatureText = readFileSync(sigPath, "utf8");
    } catch {
      throw new PluginCatalogError(`missing ${PLUGIN_SIGNATURE_NAME} (signing required)`);
    }
    verifyPluginSignature(pluginJsonBytes, moduleBytes, signatureText, {
      signingKey: options.signingKey,
      publicKeyRaw: options.publicKeyRaw,
    });
  } else if (!options.allowUnsigned) {
    throw new PluginCatalogError(
      `plugin signing not configured; set ${ENV_PUBLIC_KEY} (Ed25519) or ${ENV_SIGNING_KEY} (HMAC legacy) or ${ENV_ALLOW_UNSIGNED}=1 for development`,
    );
  }

  const items: PluginCatalogItem[] = [];
  for (const nodeDef of nodes) {
    if (!nodeDef || typeof nodeDef !== "object" || Array.isArray(nodeDef)) {
      throw new PluginCatalogError("each nodes[] entry must be an object");
    }
    const node = nodeDef as Record<string, unknown>;
    const type = node.type;
    const entry = node.entry;
    if (typeof type !== "string" || !type) {
      throw new PluginCatalogError("nodes[].type must be a non-empty string");
    }
    if (typeof entry !== "string" || !entry.includes(":")) {
      throw new PluginCatalogError("nodes[].entry must be 'module:attr'");
    }
    const inputs = asStringArray(node.inputs, "nodes[].inputs");
    const outputs = asStringArray(node.outputs, "nodes[].outputs");
    const label = typeof node.label === "string" && node.label ? node.label : type;
    const description = typeof node.description === "string" ? node.description : undefined;
    items.push({
      type,
      label,
      ...(description ? { description } : {}),
      inputs: inputs.map((name) => ({ name })),
      outputs: outputs.map((name) => ({ name })),
      ...(typeof record.id === "string" ? { pluginId: record.id } : {}),
      ...(typeof record.version === "string" ? { pluginVersion: record.version } : {}),
    });
  }
  return items;
}

export function loadPluginCatalogFromEnv(
  environ: NodeJS.Dict<string> = process.env,
): PluginCatalogItem[] {
  const rawDirs = (environ[ENV_PLUGIN_DIRS] || "").trim();
  if (!rawDirs) return [];

  const roots = rawDirs
    .split(":")
    .map((part) => part.trim())
    .filter(Boolean);
  const signingKeyRaw = environ[ENV_SIGNING_KEY];
  const signingKey = signingKeyRaw ? Buffer.from(signingKeyRaw, "utf8") : undefined;
  const publicKeyRawText = (environ[ENV_PUBLIC_KEY] || "").trim();
  const publicKeyRaw = publicKeyRawText ? parseEd25519PublicKeyHex(publicKeyRawText) : undefined;
  const allowUnsigned = (environ[ENV_ALLOW_UNSIGNED] || "").trim() === "1";

  const items: PluginCatalogItem[] = [];
  for (const directory of iterPluginDirectories(roots)) {
    items.push(
      ...loadPluginDirectoryMetadata(directory, { signingKey, publicKeyRaw, allowUnsigned }),
    );
  }
  return items;
}
