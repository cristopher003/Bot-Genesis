/**
 * @bot-genesis/flow-schema — canonical JSON Schema (draft 2020-12) contracts
 * for canvas.json / flow.ir.json / manifest.json / variables.schema.json,
 * plus generated TS types and Ajv runtime validators.
 *
 * Consumers: apps/studio-web, apps/control-plane-api (pnpm path dep).
 * Python mirror: python/flow_schema (uv workspace path dep) — see
 * python/flow_schema/__init__.py for the equivalent Python surface.
 */

export * from "./generated/types.js";
export {
  validateCanvas,
  validateFlowIr,
  validateManifest,
  validateVariables,
  canvasSchema,
  flowIrSchema,
  manifestSchema,
  variablesSchema,
} from "./validators.js";
export type { ValidationResult } from "./validators.js";
export {
  CanvasCompilerError,
  compileCanvas,
  computeNodeInputs,
  computeNodeOutputs,
  getCanvasDiagnostics,
} from "./canvas-compiler.js";
export type {
  CanvasDiagnostic,
  CanvasNodeDefinition,
  CanvasNodeRegistry,
  CompileCanvasOptions,
  NodePortDefinition,
} from "./canvas-compiler.js";

/**
 * schemaVersion values this package's Canvas/FlowIR schemas accept
 * (canvas.schema.json / flow.ir.schema.json's `enum`). manifest.json and
 * variables.schema.json remain pinned to the bare SCHEMA_VERSION const
 * below — only Canvas/FlowIR gained the additive "2026-02" control-node
 * revision (state-and-branching design.md's "Compatibilidad" decision).
 */
export const SUPPORTED_SCHEMA_VERSIONS = ["2026-01", "2026-02"] as const;

/**
 * Wire-format contract version (calendar-tagged). Orthogonal to this
 * package's own semver release. Bumps only on breaking data-shape changes —
 * see design.md "package version vs. schemaVersion are separate axes".
 */
export const SCHEMA_VERSION = "2026-01" as const;
