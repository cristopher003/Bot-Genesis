/**
 * @bot-genesis/shared-types — the SMALLEST dual-language contract package.
 *
 * Only contracts that genuinely cross the Node<->Python boundary
 * (`RunRequest`/`RunResult` for the `/run` endpoint, PRD Épica 5) are
 * schema-first/codegen'd, mirroring flow-schema/provider-contracts' pattern.
 * TS-only UI/backend helper types with no Python consumer (pagination) are
 * hand-written directly in this directory and re-exported below — see
 * design.md "which packages are dual-language".
 *
 * Consumers: apps/studio-web, apps/control-plane-api (pnpm path dep).
 * Python mirror (RunRequest/RunResult only): python/shared_types (uv
 * workspace path dep) — see python/shared_types/__init__.py.
 */

export * from "./generated/types.js";
export {
  validateRunRequest,
  validateRunResult,
  runRequestSchema,
  runResultSchema,
} from "./validators.js";
export type { ValidationResult } from "./validators.js";

// TS-only, hand-written, NOT codegen'd — see ./pagination.ts.
export * from "./pagination.js";

// TS-only, hand-written, NOT codegen'd — Épica 2 entity/auth wire DTOs.
// Mirrors the pagination.ts precedent exactly; see ./domain/index.ts and
// design.md "DTO Placement and Mapping".
export * from "./domain/index.js";

/**
 * Wire-format contract version (calendar-tagged) for the codegen'd
 * cross-boundary contracts only. Orthogonal to this package's own semver
 * release — see design.md "package version vs. schemaVersion are separate
 * axes".
 */
export const SCHEMA_VERSION = "2026-01" as const;
