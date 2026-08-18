/**
 * @bot-genesis/node-definitions — TS-primary stub (per design.md's package
 * layout table: "node-definitions, export-import: TS-primary stubs now;
 * adopt dual pattern later if they cross the boundary").
 *
 * This is the node-registry contract for the studio's node palette (PRD
 * Épica 4 "Implementar librería de nodos MVP") and, later, for the
 * canvas -> Flow IR compiler's node-type validation (Épica 3/4). Deliberately
 * thin at this stage — real node behavior/execution belongs to
 * apps/runtime-api's node executors (Épica 5), not here. What IS real: the
 * registry contract itself, plus the 6 base node kinds the PRD's prompt
 * maestro names explicitly (chat_input, llm, http_tool, stt, tts,
 * chat_output) — not empty stubs.
 */

export type NodeCategory = "input" | "output" | "llm" | "stt" | "tts" | "tool" | "logic" | "plugin";

export interface NodePortDefinition {
  /** Port name — matches FlowNode.inputs/outputs entries in @bot-genesis/flow-schema. */
  name: string;
  label?: string;
  /** Free-form data-type hint for the studio UI (e.g. "text", "audio"), not a strict type system. */
  dataType?: string;
}

export interface NodeDefinition {
  /** Runtime node executor key — matches FlowNode.type in @bot-genesis/flow-schema's flow.ir.schema.json. */
  type: string;
  category: NodeCategory;
  label: string;
  description?: string;
  inputs: NodePortDefinition[];
  outputs: NodePortDefinition[];
  /**
   * Documents which @bot-genesis/provider-contracts config shape this
   * node's `config` object should validate against, when applicable. This
   * is a human/tooling-readable pointer only — NOT a JSON Schema $ref (no
   * cross-package schema $ref is allowed, see design.md's Architecture
   * Decisions Changelog).
   */
  configContract?: string;
  /** Typed editor form rendered by Studio for node-specific configuration. */
  configForm?:
    | "set-variable"
    | "condition"
    | "switch"
    | "text-response"
    | "await-external"
    | "rag-retrieve"
    | "delay"
    | "fork"
    | "merge"
    | "loop"
    | "subflow"
    | "channel-response";
}

/**
 * In-memory node-type registry. The studio (apps/studio-web) will use this
 * to populate the node palette and to validate canvas.json node types before
 * compiling to flow.ir.json; the control plane / compiler may use it for
 * server-side validation.
 */
export class NodeRegistry {
  private readonly definitions = new Map<string, NodeDefinition>();

  register(definition: NodeDefinition): void {
    if (this.definitions.has(definition.type)) {
      throw new Error(`NodeRegistry: node type "${definition.type}" is already registered.`);
    }
    this.definitions.set(definition.type, definition);
  }

  get(type: string): NodeDefinition | undefined {
    return this.definitions.get(type);
  }

  has(type: string): boolean {
    return this.definitions.has(type);
  }

  list(): NodeDefinition[] {
    return [...this.definitions.values()];
  }
}

/**
 * The 6 base node kinds named explicitly in the PRD's "prompt maestro"
 * (Alcance del MVP -> runtime con nodos chat_input, llm, http_tool, stt,
 * tts, chat_output). Real seed data, not placeholders — Épica 4 will extend
 * this list toward the full 10-15 node MVP set.
 */
export const BASE_NODE_DEFINITIONS: NodeDefinition[] = [
  {
    type: "chat_input",
    category: "input",
    label: "Chat Input",
    description: "Entry point for a text message from the calling channel (api/webchat/voice).",
    inputs: [],
    outputs: [{ name: "text", dataType: "text" }],
  },
  {
    type: "llm",
    category: "llm",
    label: "LLM",
    description: "Sends the input to a language model provider and returns its response.",
    inputs: [{ name: "text", dataType: "text" }],
    outputs: [{ name: "response", dataType: "text" }],
    configContract: "@bot-genesis/provider-contracts LlmProviderConfig",
  },
  {
    type: "stt",
    category: "stt",
    label: "Speech to Text",
    description: "Transcribes an inbound audio stream into text.",
    inputs: [{ name: "audio", dataType: "audio" }],
    outputs: [{ name: "text", dataType: "text" }],
    configContract: "@bot-genesis/provider-contracts SttProviderConfig",
  },
  {
    type: "tts",
    category: "tts",
    label: "Text to Speech",
    description: "Synthesizes text into an outbound audio stream.",
    inputs: [{ name: "text", dataType: "text" }],
    outputs: [{ name: "audio", dataType: "audio" }],
    configContract: "@bot-genesis/provider-contracts TtsProviderConfig",
  },
  {
    type: "http_tool",
    category: "tool",
    label: "HTTP Tool",
    description: "Calls an external HTTP endpoint (PRD 'herramientas' compatibility requirement).",
    inputs: [{ name: "request", dataType: "object" }],
    outputs: [{ name: "response", dataType: "object" }],
    configContract: "@bot-genesis/provider-contracts HttpToolProviderConfig",
  },
  {
    type: "chat_output",
    category: "output",
    label: "Chat Output",
    description: "Terminal node that returns the final response to the calling channel.",
    inputs: [{ name: "response", dataType: "text" }],
    outputs: [],
  },
  {
    type: "text_response",
    category: "output",
    label: "Text Response",
    description:
      "Writes a fixed or templated reply into current_text (no LLM). Placeholders: {{input}}, {{text}}, {{variables.name}}.",
    inputs: [{ name: "text", dataType: "text" }],
    outputs: [{ name: "text", dataType: "text" }],
    configForm: "text-response",
  },
  {
    type: "await_external",
    category: "logic",
    label: "Await External",
    description:
      "Ends the turn waiting for an external resume (CRM/agent). Sets _awaitExternal; /run returns status waiting.",
    inputs: [{ name: "in" }],
    outputs: [{ name: "out" }],
    configForm: "await-external",
  },
  {
    type: "rag_retrieve",
    category: "tool",
    label: "Recuperar conocimiento",
    description:
      "Recupera fragmentos de una base de conocimiento del proyecto en variables._ragContext (para el LLM).",
    inputs: [{ name: "in", dataType: "text" }],
    outputs: [{ name: "out", dataType: "text" }],
    configForm: "rag-retrieve",
  },
  {
    type: "channel_response",
    category: "output",
    label: "Channel Response",
    description:
      "Structured outbound messages (text / interactive buttons|list / media) for rich channels; text fallback for api/webchat.",
    inputs: [{ name: "text", dataType: "text" }],
    outputs: [{ name: "text", dataType: "text" }],
    configForm: "channel-response",
  },
  {
    type: "delay",
    category: "logic",
    label: "Delay",
    description: "Suspends the current route for a fixed duration (milliseconds).",
    inputs: [{ name: "in" }],
    outputs: [{ name: "out" }],
    configForm: "delay",
  },
  {
    type: "fork",
    category: "logic",
    label: "Fork",
    description: "Fans out to every declared branch in parallel; each path must reach a merge.",
    inputs: [{ name: "in" }],
    outputs: [],
    configForm: "fork",
  },
  {
    type: "merge",
    category: "logic",
    label: "Merge",
    description: "Barrier that continues only after every expected input arrives (mode all).",
    inputs: [],
    outputs: [{ name: "out" }],
    configForm: "merge",
  },
  {
    type: "loop",
    category: "logic",
    label: "Loop",
    description: "Bounded while: takes body while condition holds and iterations < maxIterations.",
    inputs: [{ name: "in" }],
    outputs: [{ name: "body" }, { name: "done" }],
    configForm: "loop",
  },
  {
    type: "subflow",
    category: "logic",
    label: "Subflow",
    description: "Runs an inline nested FlowIR (nodes/edges) with a max nesting depth.",
    inputs: [{ name: "in" }],
    outputs: [{ name: "out" }],
    configForm: "subflow",
  },
  {
    type: "set_variable",
    category: "logic",
    label: "Set Variable",
    description: "Writes a JSON value into deterministic execution state.",
    inputs: [{ name: "in" }],
    outputs: [{ name: "out" }],
    configForm: "set-variable",
  },
  {
    type: "if_else",
    category: "logic",
    label: "If / Else",
    description: "Chooses exactly one route from a safe structured condition.",
    inputs: [{ name: "in" }],
    outputs: [{ name: "true" }, { name: "false" }],
    configForm: "condition",
  },
  {
    type: "switch",
    category: "logic",
    label: "Switch",
    description: "Matches a JSON value against cases and otherwise uses default.",
    inputs: [{ name: "in" }],
    outputs: [{ name: "default" }],
    configForm: "switch",
  },
];

/**
 * Catalog item shape returned by Control Plane `GET /plugins/catalog`
 * (metadata only — no executable entry).
 */
export interface PluginCatalogItem {
  type: string;
  label: string;
  description?: string;
  inputs: Array<{ name: string; label?: string; dataType?: string }>;
  outputs: Array<{ name: string; label?: string; dataType?: string }>;
  pluginId?: string;
  pluginVersion?: string;
}

/** Maps plugin catalog items to NodeDefinition entries (category `plugin`). */
export function definitionsFromPluginCatalog(
  items: readonly PluginCatalogItem[],
): NodeDefinition[] {
  return items.map((item) => ({
    type: item.type,
    category: "plugin" as const,
    label: item.label || item.type,
    description:
      item.description ??
      (item.pluginId ? `Plugin ${item.pluginId}` : "Operator-signed plugin node"),
    inputs: item.inputs.map((port) => ({
      name: port.name,
      ...(port.label ? { label: port.label } : {}),
      ...(port.dataType ? { dataType: port.dataType } : {}),
    })),
    outputs: item.outputs.map((port) => ({
      name: port.name,
      ...(port.label ? { label: port.label } : {}),
      ...(port.dataType ? { dataType: port.dataType } : {}),
    })),
  }));
}

/** Builds a NodeRegistry with BASE_NODE_DEFINITIONS plus optional extras (e.g. plugins). */
export function createDefaultNodeRegistry(
  extra: readonly NodeDefinition[] = [],
): NodeRegistry {
  const registry = new NodeRegistry();
  for (const definition of BASE_NODE_DEFINITIONS) {
    registry.register(definition);
  }
  for (const definition of extra) {
    registry.register(definition);
  }
  return registry;
}
