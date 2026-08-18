/**
 * Ajv-compiled runtime validators for the canonical flow-schema contracts.
 *
 * Both this file AND python/flow_schema/validators.py validate against the
 * exact same schemas/*.json documents — no independently-authored validation
 * logic to drift between languages (see design.md "Validation Strategy").
 */
import { Ajv2020 } from "ajv/dist/2020.js";
import type { ErrorObject, ValidateFunction } from "ajv";
import type { FormatsPlugin } from "ajv-formats";
import { createRequire } from "node:module";

import type { Canvas } from "./generated/types.js";
import type { FlowIr } from "./generated/types.js";
import type { Manifest } from "./generated/types.js";
import type { VariablesManifest } from "./generated/types.js";

const require = createRequire(import.meta.url);

// Loaded via CommonJS `require` (not ESM `import`/import-attributes) so
// this module works identically whether run from compiled dist/ or directly
// from src/ under a test runner, and to sidestep a known NodeNext ESM/CJS
// interop quirk with ajv-formats' default-only CJS export (its .d.ts has no
// `export =`, so a static `import` resolves to an uncallable namespace type).
const addFormats = require("ajv-formats") as FormatsPlugin;

// Loaded via CommonJS `require` (not ESM JSON import assertions) so this
// module works identically whether run from compiled dist/ or directly from
// src/ under a test runner — no import-attribute syntax to keep in sync
// across Node engine versions.
export const canvasSchema = require("../schemas/canvas.schema.json") as object;
export const flowIrSchema = require("../schemas/flow.ir.schema.json") as object;
export const manifestSchema = require("../schemas/manifest.schema.json") as object;
export const variablesSchema = require("../schemas/variables.schema.json") as object;

const ajv = new Ajv2020({ allErrors: true, strict: true });
addFormats(ajv);

export interface ValidationResult<T> {
  valid: boolean;
  data: T | null;
  errors: ErrorObject[] | null;
}

function makeValidator<T>(schema: object): ValidateFunction<T> {
  return ajv.compile<T>(schema);
}

const canvasValidateFn = makeValidator<Canvas>(canvasSchema);
const flowIrValidateFn = makeValidator<FlowIr>(flowIrSchema);
const manifestValidateFn = makeValidator<Manifest>(manifestSchema);
const variablesValidateFn = makeValidator<VariablesManifest>(variablesSchema);

function runValidator<T>(fn: ValidateFunction<T>, input: unknown): ValidationResult<T> {
  const valid = fn(input) as boolean;
  return {
    valid,
    data: valid ? (input as T) : null,
    errors: valid ? null : ((fn.errors ?? null) as ErrorObject[] | null),
  };
}

export function validateCanvas(input: unknown): ValidationResult<Canvas> {
  return runValidator<Canvas>(canvasValidateFn, input);
}

export function validateFlowIr(input: unknown): ValidationResult<FlowIr> {
  return runValidator<FlowIr>(flowIrValidateFn, input);
}

export function validateManifest(input: unknown): ValidationResult<Manifest> {
  return runValidator<Manifest>(manifestValidateFn, input);
}

export function validateVariables(input: unknown): ValidationResult<VariablesManifest> {
  return runValidator<VariablesManifest>(variablesValidateFn, input);
}
