/**
 * Canonical bundle codec: directory / ZIP with exactly four JSON documents.
 * Fail-closed validation (schemas, schemaVersion, traversal, symlinks,
 * duplicates, binaries, sizes, unknown files, secrets).
 */

import { lstat, mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { join, normalize, sep } from "node:path";

import {
  SCHEMA_VERSION,
  SUPPORTED_SCHEMA_VERSIONS,
  validateCanvas,
  validateFlowIr,
  validateManifest,
  validateVariables,
  type Canvas,
  type FlowIr,
  type Manifest,
  type VariablesManifest,
} from "@bot-genesis/flow-schema";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

import { deriveManifestAndVariables, type DeriveManifestOptions } from "./derive-manifest.js";

export const BUNDLE_FILENAMES = [
  "canvas.json",
  "flow.ir.json",
  "manifest.json",
  "variables.schema.json",
] as const;

export type BundleFilename = (typeof BUNDLE_FILENAMES)[number];

/** Directory sidecars allowed beside the four JSON docs; ignored by the codec. ZIP import still rejects them. */
export const OPTIONAL_DIRECTORY_SIDECARS = new Set([".env.example", "README.md", "Dockerfile", "input.json"]);

export const MAX_ENTRY_BYTES = 5 * 1024 * 1024;
export const MAX_BUNDLE_BYTES = 20 * 1024 * 1024;

/** Keys that must never carry literal secret/credential values in bundle JSON. */
const FORBIDDEN_SECRET_KEYS = new Set([
  "apiKey",
  "api_key",
  "password",
  "secret",
  "token",
  "accessToken",
  "access_token",
  "refreshToken",
  "clientSecret",
  "client_secret",
  "privateKey",
  "private_key",
]);

export interface BundleDocuments {
  canvas: Canvas;
  flowIr: FlowIr;
  manifest: Manifest;
  variables: VariablesManifest;
}

export interface BundleDiagnostic {
  code: string;
  message: string;
  field?: string;
  path?: string;
  details?: unknown[];
}

export class BundleValidationError extends Error {
  readonly diagnostics: BundleDiagnostic[];

  constructor(diagnostics: BundleDiagnostic[]) {
    const first = diagnostics[0]?.message ?? "Bundle validation failed";
    super(first);
    this.name = "BundleValidationError";
    this.diagnostics = diagnostics;
  }
}

function diag(code: string, message: string, extra: Partial<BundleDiagnostic> = {}): BundleDiagnostic {
  return { code, message, ...extra };
}

function assertNoDiagnostics(diagnostics: BundleDiagnostic[]): void {
  if (diagnostics.length > 0) {
    throw new BundleValidationError(diagnostics);
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseJsonUtf8(bytes: Uint8Array, path: string, diagnostics: BundleDiagnostic[]): unknown {
  if (bytes.byteLength > MAX_ENTRY_BYTES) {
    diagnostics.push(diag("ENTRY_TOO_LARGE", `Entry exceeds size limit`, { path }));
    return undefined;
  }
  if (bytes.includes(0)) {
    diagnostics.push(diag("BINARY_PAYLOAD", `Binary content is not allowed`, { path }));
    return undefined;
  }
  let text: string;
  try {
    text = strFromU8(bytes);
  } catch {
    diagnostics.push(diag("BINARY_PAYLOAD", `Entry is not valid UTF-8`, { path }));
    return undefined;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    diagnostics.push(diag("INVALID_JSON", `Entry is not valid JSON`, { path }));
    return undefined;
  }
}

function scanSecrets(value: unknown, path: string, diagnostics: BundleDiagnostic[]): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => scanSecrets(item, `${path}[${index}]`, diagnostics));
    return;
  }
  if (!isPlainObject(value)) return;
  for (const [key, child] of Object.entries(value)) {
    const childPath = path ? `${path}.${key}` : key;
    if (FORBIDDEN_SECRET_KEYS.has(key) && child !== undefined && child !== null && child !== "") {
      // Env-var *names* live under apiKeyEnvVar / authEnvVar — those keys are allowed.
      // Literal apiKey / password / token values are not.
      diagnostics.push(
        diag("SECRET_VALUE", `Secret or credential value is not allowed at ${childPath}`, {
          field: childPath,
          path: childPath,
        }),
      );
    }
    // Variable declarations must never embed a concrete `value`.
    if (key === "value" && (path === "variables.required" || /\.required\[\d+\]$/.test(path) || path.startsWith("variables.required["))) {
      diagnostics.push(
        diag("SECRET_VALUE", `Secret value is not allowed at ${childPath}`, {
          field: childPath,
          path: childPath,
        }),
      );
    }
    if (key === "headers" && isPlainObject(child)) {
      for (const [headerName, headerValue] of Object.entries(child)) {
        if (/^authorization$/i.test(headerName) && typeof headerValue === "string" && headerValue.trim()) {
          diagnostics.push(
            diag("SECRET_VALUE", `Authorization header value is not allowed`, {
              field: `${childPath}.${headerName}`,
              path: `${childPath}.${headerName}`,
            }),
          );
        }
      }
    }
    scanSecrets(child, childPath, diagnostics);
  }
}

function assertRequiredEnvConsistency(
  manifest: Manifest,
  variables: VariablesManifest,
  diagnostics: BundleDiagnostic[],
): void {
  const fromVars = variables.required.map((item) => item.name);
  const uniqueSorted = [...new Set(fromVars)].sort((a, b) => a.localeCompare(b));
  if (JSON.stringify(fromVars) !== JSON.stringify(uniqueSorted)) {
    diagnostics.push(
      diag("REQUIRED_ENV_ORDER", "variables.required names must be unique and sorted", {
        field: "variables.required",
      }),
    );
  }
  if (JSON.stringify(manifest.requiredEnv) !== JSON.stringify(uniqueSorted)) {
    diagnostics.push(
      diag("REQUIRED_ENV_MISMATCH", "manifest.requiredEnv must equal ordered unique variables.required[].name", {
        field: "manifest.requiredEnv",
      }),
    );
  }
}

/**
 * `allowed` defaults to the single pinned `SCHEMA_VERSION` (manifest.json /
 * variables.schema.json — both still strictly "2026-01", per their own
 * schemas' `enum`/`Literal`). canvas.json / flow.ir.json pass
 * `SUPPORTED_SCHEMA_VERSIONS` (["2026-01", "2026-02"]) instead: the
 * state-and-branching control-node revision is purely additive (2026-01
 * documents remain readable verbatim — tasks.md 4.3 "Leer revisión previa
 * ... sin migración automática"), so import must accept EITHER, while
 * `buildBundleDocuments` below still WRITES 2026-01 whenever the canvas has
 * no control nodes, to avoid needlessly bumping every existing bot's wire
 * version on a routine re-export.
 */
function checkSchemaVersion(
  doc: { schemaVersion?: string },
  field: string,
  diagnostics: BundleDiagnostic[],
  allowed: readonly string[] = [SCHEMA_VERSION],
): void {
  if (!allowed.includes(String(doc.schemaVersion))) {
    diagnostics.push(
      diag("UNSUPPORTED_SCHEMA", `Unsupported schemaVersion "${String(doc.schemaVersion)}"`, {
        field,
      }),
    );
  }
}

/**
 * Validates the four logical documents (already parsed). Fail-closed.
 */
export function validateBundleDocuments(raw: {
  canvas: unknown;
  flowIr: unknown;
  manifest: unknown;
  variables: unknown;
}): BundleDocuments {
  const diagnostics: BundleDiagnostic[] = [];

  for (const [field, value] of Object.entries(raw)) {
    scanSecrets(value, field, diagnostics);
  }

  const canvasResult = validateCanvas(raw.canvas);
  if (!canvasResult.valid || !canvasResult.data) {
    diagnostics.push(
      diag("INVALID_CANVAS", "canvas.json failed schema validation", {
        field: "canvas",
        details: canvasResult.errors ?? [],
      }),
    );
  } else {
    checkSchemaVersion(canvasResult.data, "canvas.schemaVersion", diagnostics, SUPPORTED_SCHEMA_VERSIONS);
  }

  const flowIrResult = validateFlowIr(raw.flowIr);
  if (!flowIrResult.valid || !flowIrResult.data) {
    diagnostics.push(
      diag("INVALID_FLOW_IR", "flow.ir.json failed schema validation", {
        field: "flowIr",
        details: flowIrResult.errors ?? [],
      }),
    );
  } else {
    checkSchemaVersion(flowIrResult.data, "flowIr.schemaVersion", diagnostics, SUPPORTED_SCHEMA_VERSIONS);
  }

  const manifestResult = validateManifest(raw.manifest);
  if (!manifestResult.valid || !manifestResult.data) {
    diagnostics.push(
      diag("INVALID_MANIFEST", "manifest.json failed schema validation", {
        field: "manifest",
        details: manifestResult.errors ?? [],
      }),
    );
  } else {
    checkSchemaVersion(manifestResult.data, "manifest.schemaVersion", diagnostics);
  }

  const variablesResult = validateVariables(raw.variables);
  if (!variablesResult.valid || !variablesResult.data) {
    diagnostics.push(
      diag("INVALID_VARIABLES", "variables.schema.json failed schema validation", {
        field: "variables",
        details: variablesResult.errors ?? [],
      }),
    );
  } else {
    checkSchemaVersion(variablesResult.data, "variables.schemaVersion", diagnostics);
  }

  if (
    canvasResult.valid &&
    canvasResult.data &&
    flowIrResult.valid &&
    flowIrResult.data &&
    manifestResult.valid &&
    manifestResult.data &&
    variablesResult.valid &&
    variablesResult.data
  ) {
    assertRequiredEnvConsistency(manifestResult.data, variablesResult.data, diagnostics);
  }

  assertNoDiagnostics(diagnostics);

  return {
    canvas: canvasResult.data!,
    flowIr: flowIrResult.data!,
    manifest: manifestResult.data!,
    variables: variablesResult.data!,
  };
}

function canonicalJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export function documentsToFileMap(docs: BundleDocuments): Record<BundleFilename, string> {
  return {
    "canvas.json": canonicalJson(docs.canvas),
    "flow.ir.json": canonicalJson(docs.flowIr),
    "manifest.json": canonicalJson(docs.manifest),
    "variables.schema.json": canonicalJson(docs.variables),
  };
}

/** Build validated documents from Canvas + FlowIR + identity metadata. */
export function buildBundleDocuments(
  canvas: Canvas,
  flowIr: FlowIr,
  identity: Omit<DeriveManifestOptions, "flowIr">,
): BundleDocuments {
  const { manifest, variables } = deriveManifestAndVariables({ ...identity, flowIr });
  return validateBundleDocuments({ canvas, flowIr, manifest, variables });
}

export function serializeBundleZip(docs: BundleDocuments): Uint8Array {
  const files = documentsToFileMap(docs);
  const input: Record<string, Uint8Array> = {};
  for (const name of BUNDLE_FILENAMES) {
    input[name] = strToU8(files[name]);
  }
  const zipped = zipSync(input, { level: 6 });
  if (zipped.byteLength > MAX_BUNDLE_BYTES) {
    throw new BundleValidationError([diag("BUNDLE_TOO_LARGE", "Serialized ZIP exceeds size limit")]);
  }
  return zipped;
}

export async function writeBundleDirectory(docs: BundleDocuments, directory: string): Promise<void> {
  await mkdir(directory, { recursive: true });
  const files = documentsToFileMap(docs);
  for (const name of BUNDLE_FILENAMES) {
    await writeFile(join(directory, name), files[name], "utf8");
  }
}

function normalizeEntryName(name: string): string | null {
  const cleaned = name.replace(/\\/g, "/").replace(/^\.\//, "");
  if (!cleaned || cleaned.includes("..") || cleaned.startsWith("/") || cleaned.includes("\0")) {
    return null;
  }
  // Reject nested paths — only root-level filenames are allowed.
  if (cleaned.includes("/")) {
    return null;
  }
  return cleaned;
}

export function parseBundleZip(buffer: Uint8Array | Buffer): BundleDocuments {
  const diagnostics: BundleDiagnostic[] = [];
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.byteLength > MAX_BUNDLE_BYTES) {
    throw new BundleValidationError([diag("BUNDLE_TOO_LARGE", "ZIP exceeds size limit")]);
  }

  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes, { filter: () => true });
  } catch {
    throw new BundleValidationError([diag("INVALID_ZIP", "Unable to read ZIP archive")]);
  }

  const seen = new Set<string>();
  const byName = new Map<string, Uint8Array>();

  for (const rawName of Object.keys(entries)) {
    // Skip directory markers.
    if (rawName.endsWith("/")) continue;
    const name = normalizeEntryName(rawName);
    if (name === null) {
      diagnostics.push(diag("PATH_TRAVERSAL", `Unsafe ZIP entry path`, { path: rawName }));
      continue;
    }
    if (seen.has(name)) {
      diagnostics.push(diag("DUPLICATE_ENTRY", `Duplicate ZIP entry`, { path: name }));
      continue;
    }
    seen.add(name);
    if (!(BUNDLE_FILENAMES as readonly string[]).includes(name)) {
      diagnostics.push(diag("UNKNOWN_FILE", `File not in allowlist`, { path: name }));
      continue;
    }
    byName.set(name, entries[rawName]!);
  }

  for (const required of BUNDLE_FILENAMES) {
    if (!byName.has(required)) {
      diagnostics.push(diag("MISSING_FILE", `Required file missing`, { path: required }));
    }
  }

  assertNoDiagnostics(diagnostics);

  const canvas = parseJsonUtf8(byName.get("canvas.json")!, "canvas.json", diagnostics);
  const flowIr = parseJsonUtf8(byName.get("flow.ir.json")!, "flow.ir.json", diagnostics);
  const manifest = parseJsonUtf8(byName.get("manifest.json")!, "manifest.json", diagnostics);
  const variables = parseJsonUtf8(byName.get("variables.schema.json")!, "variables.schema.json", diagnostics);
  assertNoDiagnostics(diagnostics);

  return validateBundleDocuments({ canvas, flowIr, manifest, variables });
}

export async function parseBundleDirectory(directory: string): Promise<BundleDocuments> {
  const diagnostics: BundleDiagnostic[] = [];
  const dirStat = await lstat(directory);
  if (dirStat.isSymbolicLink()) {
    throw new BundleValidationError([diag("SYMLINK", "Bundle directory must not be a symlink", { path: directory })]);
  }
  if (!dirStat.isDirectory()) {
    throw new BundleValidationError([diag("NOT_A_DIRECTORY", "Bundle path is not a directory", { path: directory })]);
  }

  const resolvedRoot = await realpath(directory);
  const names = await readdir(directory);
  const byName = new Map<string, Uint8Array>();

  for (const name of names) {
    if (name === "." || name === "..") continue;
    const full = join(directory, name);
    const st = await lstat(full);
    if (st.isSymbolicLink()) {
      diagnostics.push(diag("SYMLINK", `Symlink entries are not allowed`, { path: name }));
      continue;
    }
    if (st.isDirectory()) {
      diagnostics.push(diag("UNKNOWN_FILE", `Nested directories are not allowed`, { path: name }));
      continue;
    }
    const resolved = await realpath(full);
    const relative = resolved.startsWith(resolvedRoot + sep) || resolved === resolvedRoot
      ? resolved.slice(resolvedRoot.length + (resolved === resolvedRoot ? 0 : 1))
      : null;
    if (relative === null || relative.includes("..") || normalize(relative) !== name) {
      diagnostics.push(diag("PATH_TRAVERSAL", `Unsafe filesystem entry`, { path: name }));
      continue;
    }
    if (OPTIONAL_DIRECTORY_SIDECARS.has(name)) {
      continue;
    }
    if (!(BUNDLE_FILENAMES as readonly string[]).includes(name)) {
      diagnostics.push(diag("UNKNOWN_FILE", `File not in allowlist`, { path: name }));
      continue;
    }
    if (st.size > MAX_ENTRY_BYTES) {
      diagnostics.push(diag("ENTRY_TOO_LARGE", `Entry exceeds size limit`, { path: name }));
      continue;
    }
    const buf = await readFile(full);
    byName.set(name, new Uint8Array(buf));
  }

  for (const required of BUNDLE_FILENAMES) {
    if (!byName.has(required)) {
      diagnostics.push(diag("MISSING_FILE", `Required file missing`, { path: required }));
    }
  }

  assertNoDiagnostics(diagnostics);

  const canvas = parseJsonUtf8(byName.get("canvas.json")!, "canvas.json", diagnostics);
  const flowIr = parseJsonUtf8(byName.get("flow.ir.json")!, "flow.ir.json", diagnostics);
  const manifest = parseJsonUtf8(byName.get("manifest.json")!, "manifest.json", diagnostics);
  const variables = parseJsonUtf8(byName.get("variables.schema.json")!, "variables.schema.json", diagnostics);
  assertNoDiagnostics(diagnostics);

  return validateBundleDocuments({ canvas, flowIr, manifest, variables });
}

/** Strip FlowIR.version for structural comparison (server allocates version). */
export function normalizeFlowIrForCompare(flowIr: FlowIr): Omit<FlowIr, "version"> {
  const { version: _version, ...rest } = flowIr;
  return rest;
}

function stableStringify(value: unknown): string {
  return JSON.stringify(sortKeysDeep(value));
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .sort()
        .map((key) => [key, sortKeysDeep((value as Record<string, unknown>)[key])]),
    );
  }
  return value;
}

export function flowIrEquivalent(a: FlowIr, b: FlowIr): boolean {
  return stableStringify(normalizeFlowIrForCompare(a)) === stableStringify(normalizeFlowIrForCompare(b));
}

/** Canonical JSON string for Canvas round-trip comparison. */
export function canonicalCanvasJson(canvas: Canvas): string {
  return JSON.stringify(canvas);
}
