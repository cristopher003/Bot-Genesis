/**
 * Ajv-compiled runtime validators for the canonical provider-contracts.
 *
 * Both this file AND python/provider_contracts/validators.py validate
 * against the exact same schemas/*.json documents — no independently
 * authored validation logic to drift between languages (see design.md
 * "Validation Strategy").
 */
import { Ajv2020 } from "ajv/dist/2020.js";
import type { ErrorObject, ValidateFunction } from "ajv";
import type { FormatsPlugin } from "ajv-formats";
import { createRequire } from "node:module";

import type { LlmProviderConfig } from "./generated/types.js";
import type { SttProviderConfig } from "./generated/types.js";
import type { TtsProviderConfig } from "./generated/types.js";
import type { HttpToolProviderConfig } from "./generated/types.js";

const require = createRequire(import.meta.url);

// See packages/flow-schema/src/validators.ts for why CommonJS `require` is
// used here instead of ESM `import`/import-attributes (ajv-formats' CJS
// default-only export + dist/src symmetry).
const addFormats = require("ajv-formats") as FormatsPlugin;

export const llmProviderConfigSchema = require("../schemas/llm-provider.schema.json") as object;
export const sttProviderConfigSchema = require("../schemas/stt-provider.schema.json") as object;
export const ttsProviderConfigSchema = require("../schemas/tts-provider.schema.json") as object;
export const httpToolProviderConfigSchema = require(
  "../schemas/http-tool-provider.schema.json",
) as object;

// allowUnionTypes: Ajv's strict mode rejects a `type` ARRAY (e.g.
// http-tool-provider.schema.json's `body: ["object","string","null"]`,
// added in the runtime-mvp change's §4a-C) unless this is explicitly
// enabled — this is a genuinely novel construct for this package (every
// prior schema used a single `type` string), discovered by running the
// suite after codegen, not predicted by design.md. `strict: true` otherwise
// stays on; only the specific `strictTypes` check for multi-type unions is
// relaxed.
const ajv = new Ajv2020({ allErrors: true, strict: true, allowUnionTypes: true });
addFormats(ajv);

export interface ValidationResult<T> {
  valid: boolean;
  data: T | null;
  errors: ErrorObject[] | null;
}

function makeValidator<T>(schema: object): ValidateFunction<T> {
  return ajv.compile<T>(schema);
}

const llmValidateFn = makeValidator<LlmProviderConfig>(llmProviderConfigSchema);
const sttValidateFn = makeValidator<SttProviderConfig>(sttProviderConfigSchema);
const ttsValidateFn = makeValidator<TtsProviderConfig>(ttsProviderConfigSchema);
const httpToolValidateFn = makeValidator<HttpToolProviderConfig>(httpToolProviderConfigSchema);

function runValidator<T>(fn: ValidateFunction<T>, input: unknown): ValidationResult<T> {
  const valid = fn(input) as boolean;
  return {
    valid,
    data: valid ? (input as T) : null,
    errors: valid ? null : ((fn.errors ?? null) as ErrorObject[] | null),
  };
}

export function validateLlmProviderConfig(input: unknown): ValidationResult<LlmProviderConfig> {
  return runValidator<LlmProviderConfig>(llmValidateFn, input);
}

export function validateSttProviderConfig(input: unknown): ValidationResult<SttProviderConfig> {
  return runValidator<SttProviderConfig>(sttValidateFn, input);
}

export function validateTtsProviderConfig(input: unknown): ValidationResult<TtsProviderConfig> {
  return runValidator<TtsProviderConfig>(ttsValidateFn, input);
}

export function validateHttpToolProviderConfig(
  input: unknown,
): ValidationResult<HttpToolProviderConfig> {
  return runValidator<HttpToolProviderConfig>(httpToolValidateFn, input);
}
