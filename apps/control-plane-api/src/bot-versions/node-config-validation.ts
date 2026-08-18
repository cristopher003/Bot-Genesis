import {
  validateHttpToolProviderConfig,
  validateLlmProviderConfig,
  validateSttProviderConfig,
  validateTtsProviderConfig,
  type ValidationResult,
} from "@bot-genesis/provider-contracts";
import type { FlowIr } from "@bot-genesis/flow-schema";

type ProviderConfigValidator = (data: unknown) => ValidationResult<unknown>;

/**
 * A DATA map, not a switch — mirrors @bot-genesis/node-definitions' registry
 * shape, and makes "is this type known at all?" a single Object.hasOwn call.
 *
 * `null` means KNOWN-BUT-NO-CONTRACT. `undefined` (absent key) means UNKNOWN
 * TYPE -> reject. Lookups use Object.hasOwn, never `map[type] !== undefined`.
 *
 * Plugin catalog types are NOT listed here permanently — pass them via
 * `extraKnownTypes` on `findNodeConfigViolation`.
 */
export const NODE_CONFIG_VALIDATORS: Readonly<Record<string, ProviderConfigValidator | null>> = {
  chat_input: null,
  chat_output: null,
  llm: validateLlmProviderConfig as ProviderConfigValidator,
  stt: validateSttProviderConfig as ProviderConfigValidator,
  tts: validateTtsProviderConfig as ProviderConfigValidator,
  http_tool: validateHttpToolProviderConfig as ProviderConfigValidator,
  text_response: null,
  await_external: null,
  rag_retrieve: null,
  channel_response: null,
  delay: null,
  fork: null,
  merge: null,
  loop: null,
  subflow: null,
  set_variable: null,
  if_else: null,
  switch: null,
};

export interface NodeConfigViolation {
  nodeId: string;
  nodeType: string;
  result: ValidationResult<unknown> | null; // null => unknown node type
}

export interface FindNodeConfigViolationOptions {
  /** Types known from the plugin catalog (treated as known-without-contract). */
  extraKnownTypes?: ReadonlySet<string>;
}

/**
 * Returns the FIRST violation, or null if every node passes. First-only
 * (rather than collecting all) matches the existing create() flow, which
 * throws on the first failing gate.
 */
export function findNodeConfigViolation(
  flowIr: FlowIr,
  options: FindNodeConfigViolationOptions = {},
): NodeConfigViolation | null {
  const extra = options.extraKnownTypes ?? new Set<string>();
  for (const node of flowIr.nodes) {
    if (!Object.hasOwn(NODE_CONFIG_VALIDATORS, node.type)) {
      if (extra.has(node.type)) {
        continue; // plugin / catalog type — no provider contract
      }
      return { nodeId: node.id, nodeType: node.type, result: null };
    }
    const validator = NODE_CONFIG_VALIDATORS[node.type];
    if (validator === null || validator === undefined) {
      continue; // known type, no config contract — skip by design
    }
    // schemaVersion is INHERITED from the enclosing FlowIr; see design.md §7.
    // node.config is spread LAST so an explicit (and possibly wrong, and
    // therefore correctly rejected) schemaVersion still wins.
    const candidate = { schemaVersion: flowIr.schemaVersion, ...node.config };
    const result = validator(candidate);
    if (!result.valid) {
      return { nodeId: node.id, nodeType: node.type, result };
    }
  }
  return null;
}
