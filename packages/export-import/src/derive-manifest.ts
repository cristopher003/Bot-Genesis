/**
 * Deterministic derivation of manifest.json + variables.schema.json from a
 * validated FlowIR, using node-definitions (capabilities) and
 * provider-contracts field names (env var references). Emits names/metadata
 * only — never secret values (ADR-0009).
 */

import type { FlowIr, Manifest, VariablesManifest, VariableDeclaration } from "@bot-genesis/flow-schema";
import { SCHEMA_VERSION } from "@bot-genesis/flow-schema";
import { createDefaultNodeRegistry, type NodeCategory, type NodeRegistry } from "@bot-genesis/node-definitions";

const CATEGORY_TO_CAPABILITY: Record<NodeCategory, string> = {
  input: "chat",
  output: "chat",
  llm: "llm",
  stt: "stt",
  tts: "tts",
  tool: "tools",
  logic: "logic",
  plugin: "plugins",
};

const ENV_REF_KEYS = ["apiKeyEnvVar", "authEnvVar"] as const;

/**
 * `http_tool`'s declarative `auth` (bearer | api-key-header) nests its
 * env-var reference at `config.auth.envVar` rather than as a flat config
 * key like `ENV_REF_KEYS`'s entries — see
 * packages/provider-contracts/schemas/http-tool-provider.schema.json's
 * `auth` property. Read structurally (never assume a `type` value) so
 * both declarative auth variants are covered without hand-listing them.
 */
function collectNestedEnvRefs(config: Record<string, unknown>): string[] {
  const auth = config.auth;
  if (auth && typeof auth === "object" && !Array.isArray(auth)) {
    const envVar = (auth as Record<string, unknown>).envVar;
    if (typeof envVar === "string" && envVar.trim().length > 0) {
      return [envVar.trim()];
    }
  }
  return [];
}

const DEFAULT_ENV_DESCRIPTIONS: Record<string, string> = {
  OPENAI_API_KEY: "API key for OpenAI-compatible providers",
  ANTHROPIC_API_KEY: "API key for Anthropic",
};

/**
 * Env var NAMES the `whatsapp` channel requires, in the standalone runtime's
 * `apps/standalone-runtime/src/standalone_runtime/whatsapp/` adapter (design.md
 * "Interfaces" — whatsapp-channel change). Not derivable from FlowIR nodes
 * (there is no whatsapp node type — the channel is a manifest-level
 * declaration, not a canvas node), so these are appended explicitly here
 * whenever the final channel list includes `whatsapp` — the
 * whatsapp-channel spec's "Secrets by name only" requirement: exported
 * manifests MUST list these names, never their values (ADR-0009).
 */
const WHATSAPP_REQUIRED_ENV: readonly VariableDeclaration[] = [
  {
    name: "WHATSAPP_ENABLED",
    type: "boolean",
    description: 'Feature flag toggling the WhatsApp Cloud API channel ("true"/"false").',
  },
  {
    name: "WHATSAPP_VERIFY_TOKEN",
    type: "secret",
    description: "Meta webhook verification token checked against hub.verify_token on GET /webhooks/whatsapp.",
  },
  {
    name: "WHATSAPP_APP_SECRET",
    type: "secret",
    description: "Meta app secret used to verify the X-Hub-Signature-256 header on inbound webhooks.",
  },
  {
    name: "WHATSAPP_ACCESS_TOKEN",
    type: "secret",
    description: "WhatsApp Cloud API access token used for outbound Graph API message sends.",
  },
  {
    name: "WHATSAPP_PHONE_NUMBER_ID",
    type: "string",
    description: "WhatsApp Cloud API phone number id used for outbound Graph API message sends.",
  },
];

export interface DeriveManifestOptions {
  botId: string;
  name: string;
  /** Semver of the source BotVersion (non-authoritative on import). */
  version: string;
  flowIr: FlowIr;
  registry?: NodeRegistry;
  channels?: Manifest["channels"];
  runtimeMinVersion?: string;
  /** Optional multi-turn session policy copied onto the derived manifest. */
  session?: Manifest["session"];
}

export interface DerivedBundleMeta {
  manifest: Manifest;
  variables: VariablesManifest;
}

function capabilityForType(type: string, registry: NodeRegistry): string | undefined {
  const def = registry.get(type);
  if (!def) return undefined;
  return CATEGORY_TO_CAPABILITY[def.category];
}

function collectEnvRefs(config: Record<string, unknown>): string[] {
  const names: string[] = [];
  for (const key of ENV_REF_KEYS) {
    const value = config[key];
    if (typeof value === "string" && value.trim().length > 0) {
      names.push(value.trim());
    }
  }
  return names;
}

function uniqueSorted(values: Iterable<string>): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

function inferChannels(capabilities: string[], explicit?: Manifest["channels"]): Manifest["channels"] {
  if (explicit && explicit.length > 0) return [...explicit].sort() as Manifest["channels"];
  const channels = new Set<Manifest["channels"][number]>(["api"]);
  if (capabilities.includes("stt") || capabilities.includes("tts")) {
    channels.add("voice");
  }
  if (capabilities.includes("chat")) {
    channels.add("webchat");
  }
  return [...channels].sort() as Manifest["channels"];
}

/**
 * Derives manifest + variables from FlowIR. `requiredEnv` equals the ordered
 * unique list of `variables.required[].name`.
 */
export function deriveManifestAndVariables(options: DeriveManifestOptions): DerivedBundleMeta {
  const registry = options.registry ?? createDefaultNodeRegistry();
  const capabilities = new Set<string>();
  const providers: Record<string, Set<string>> = {};
  const envNames: string[] = [];

  for (const node of options.flowIr.nodes) {
    const capability = capabilityForType(node.type, registry);
    if (capability) {
      capabilities.add(capability);
    }
    const config = (node.config ?? {}) as Record<string, unknown>;
    const provider = typeof config.provider === "string" ? config.provider : undefined;
    if (capability && provider) {
      if (!providers[capability]) providers[capability] = new Set();
      providers[capability].add(provider);
    }
    envNames.push(...collectEnvRefs(config), ...collectNestedEnvRefs(config));
  }

  // Always declare chat when the flow has any node — empty capability arrays
  // fail the Manifest schema (minItems: 1).
  if (capabilities.size === 0) {
    capabilities.add("chat");
  }

  const channels = inferChannels([...capabilities], options.channels);
  const declaredByName = new Map<string, VariableDeclaration>();
  for (const name of envNames) {
    declaredByName.set(name, {
      name,
      type: "secret",
      description: DEFAULT_ENV_DESCRIPTIONS[name] ?? `Required environment variable ${name}`,
    });
  }
  if ((channels as readonly string[]).includes("whatsapp")) {
    for (const declaration of WHATSAPP_REQUIRED_ENV) {
      declaredByName.set(declaration.name, declaration);
    }
  }
  const requiredEnv = uniqueSorted(declaredByName.keys());
  const required: VariableDeclaration[] = requiredEnv.map((name) => declaredByName.get(name)!);

  const capabilityList = uniqueSorted(capabilities) as Manifest["capabilities"];
  const providersObj: Manifest["providers"] = {};
  for (const [cap, set] of Object.entries(providers)) {
    providersObj[cap] = uniqueSorted(set);
  }

  const manifest: Manifest = {
    botId: options.botId,
    name: options.name,
    version: options.version,
    schemaVersion: SCHEMA_VERSION,
    runtime: {
      type: "standalone-python",
      minVersion: options.runtimeMinVersion ?? "0.1.0",
    },
    capabilities: capabilityList,
    providers: providersObj,
    requiredEnv,
    channels,
    ...(options.session ? { session: options.session } : {}),
  };

  const variables: VariablesManifest = {
    schemaVersion: SCHEMA_VERSION,
    required,
  };

  return { manifest, variables };
}
