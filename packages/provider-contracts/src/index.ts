/**
 * @bot-genesis/provider-contracts — canonical JSON Schema (draft 2020-12)
 * contracts for LLM / STT / TTS / HTTP-tool provider configuration (the
 * `config` object of an `llm`/`stt`/`tts`/`http_tool` Flow IR node), plus
 * generated TS types and Ajv runtime validators.
 *
 * Mirrors packages/flow-schema's pattern exactly. Consumers: apps/studio-web,
 * apps/control-plane-api (pnpm path dep). Python mirror: python/provider_contracts
 * (uv workspace path dep) — see python/provider_contracts/__init__.py.
 */

export * from "./generated/types.js";
export {
  validateLlmProviderConfig,
  validateSttProviderConfig,
  validateTtsProviderConfig,
  validateHttpToolProviderConfig,
  llmProviderConfigSchema,
  sttProviderConfigSchema,
  ttsProviderConfigSchema,
  httpToolProviderConfigSchema,
} from "./validators.js";
export type { ValidationResult } from "./validators.js";

/**
 * Wire-format contract version (calendar-tagged). Orthogonal to this
 * package's own semver release — see design.md "package version vs.
 * schemaVersion are separate axes".
 */
export const SCHEMA_VERSION = "2026-01" as const;
