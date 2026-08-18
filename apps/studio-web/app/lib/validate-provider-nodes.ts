"use server";

import type { Canvas } from "@bot-genesis/flow-schema";
import {
  validateHttpToolProviderConfig,
  validateLlmProviderConfig,
  validateSttProviderConfig,
  validateTtsProviderConfig,
  type ValidationResult,
} from "@bot-genesis/provider-contracts";

export type Violation = {
  nodeId: string;
  nodeType: string;
  message: string;
};

type ProviderConfigValidator = (data: unknown) => ValidationResult<unknown>;

/**
 * Mirrors control-plane NODE_CONFIG_VALIDATORS:
 * null = known type without config contract (chat I/O); absent = unknown.
 */
const NODE_CONFIG_VALIDATORS: Readonly<Record<string, ProviderConfigValidator | null>> = {
  chat_input: null,
  chat_output: null,
  llm: validateLlmProviderConfig as ProviderConfigValidator,
  stt: validateSttProviderConfig as ProviderConfigValidator,
  tts: validateTtsProviderConfig as ProviderConfigValidator,
  http_tool: validateHttpToolProviderConfig as ProviderConfigValidator,
};

function formatValidationMessage(result: ValidationResult<unknown>): string {
  const first = result.errors?.[0];
  if (!first) return "configuración inválida";
  const missing =
    first.params && typeof first.params === "object" && "missingProperty" in first.params
      ? String((first.params as { missingProperty?: unknown }).missingProperty ?? "")
      : "";
  const path = first.instancePath?.replace(/^\//, "") || missing;
  const detail = first.message ?? "inválido";
  return path ? `${detail} (${path})` : detail;
}

export async function validateProviderNodeConfigs(canvas: Canvas): Promise<Violation | null> {
  for (const node of canvas.nodes) {
    if (!Object.hasOwn(NODE_CONFIG_VALIDATORS, node.type)) {
      return {
        nodeId: node.id,
        nodeType: node.type,
        message: `Tipo de nodo desconocido: ${node.type}`,
      };
    }
    const validator = NODE_CONFIG_VALIDATORS[node.type];
    if (validator === null || validator === undefined) {
      continue;
    }
    // Same merge as CP: canvas.schemaVersion first, node.data last.
    const candidate = { schemaVersion: canvas.schemaVersion, ...node.data };
    const result = validator(candidate);
    if (!result.valid) {
      return {
        nodeId: node.id,
        nodeType: node.type,
        message: formatValidationMessage(result),
      };
    }
  }
  return null;
}
