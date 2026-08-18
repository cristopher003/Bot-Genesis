/**
 * Ajv-compiled runtime validators for the cross-boundary shared-types
 * contracts (run-request / run-result). Pagination helpers are TS-only and
 * hand-written (see ./pagination.ts) — nothing to validate at runtime there,
 * they're plain in-process TS interfaces with no wire-format contract.
 *
 * Both this file AND python/shared_types/validators.py validate against the
 * exact same schemas/*.json documents — no independently-authored
 * validation logic to drift between languages (see design.md "Validation
 * Strategy").
 */
import { Ajv2020 } from "ajv/dist/2020.js";
import type { ErrorObject, ValidateFunction } from "ajv";
import type { FormatsPlugin } from "ajv-formats";
import { createRequire } from "node:module";

import type { RunRequest } from "./generated/types.js";
import type { RunResult } from "./generated/types.js";

const require = createRequire(import.meta.url);

// See packages/flow-schema/src/validators.ts for why CommonJS `require` is
// used here instead of ESM `import`/import-attributes.
const addFormats = require("ajv-formats") as FormatsPlugin;

export const runRequestSchema = require("../schemas/run-request.schema.json") as object;
export const runResultSchema = require("../schemas/run-result.schema.json") as object;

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

const runRequestValidateFn = makeValidator<RunRequest>(runRequestSchema);
const runResultValidateFn = makeValidator<RunResult>(runResultSchema);

function runValidator<T>(fn: ValidateFunction<T>, input: unknown): ValidationResult<T> {
  const valid = fn(input) as boolean;
  return {
    valid,
    data: valid ? (input as T) : null,
    errors: valid ? null : ((fn.errors ?? null) as ErrorObject[] | null),
  };
}

export function validateRunRequest(input: unknown): ValidationResult<RunRequest> {
  return runValidator<RunRequest>(runRequestValidateFn, input);
}

export function validateRunResult(input: unknown): ValidationResult<RunResult> {
  return runValidator<RunResult>(runResultValidateFn, input);
}
