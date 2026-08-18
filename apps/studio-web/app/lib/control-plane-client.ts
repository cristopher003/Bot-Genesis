import type { Canvas, FlowIr } from "@bot-genesis/flow-schema";

const API_URL = process.env.NEXT_PUBLIC_CONTROL_PLANE_API_URL ?? "http://localhost:3001";
let accessToken: string | null = null;
const TOKEN_KEY = "bot-genesis.studio.access-token";

function browserStorage() {
  return typeof window === "undefined" ? null : window.localStorage;
}

function restoreToken() {
  if (accessToken) return accessToken;
  accessToken = browserStorage()?.getItem(TOKEN_KEY) ?? null;
  return accessToken;
}

function persistToken(token: string | null) {
  accessToken = token;
  const storage = browserStorage();
  if (!storage) return;
  if (token) storage.setItem(TOKEN_KEY, token);
  else storage.removeItem(TOKEN_KEY);
}

export class ControlPlaneError extends Error {
  constructor(message: string, readonly status: number, readonly body?: unknown) {
    super(message);
  }
}

function authHeaders(extra?: HeadersInit): HeadersInit {
  return {
    ...(restoreToken() ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...extra,
  };
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  // Never force JSON Content-Type for FormData — the browser must set the
  // multipart boundary. For other bodies, default to application/json.
  const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
  if (!isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  for (const [key, value] of Object.entries(authHeaders())) {
    if (!headers.has(key) && typeof value === "string") headers.set(key, value);
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers,
  });
  const body: unknown = response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (response.status === 401) {
    persistToken(null);
    if (typeof window !== "undefined") window.location.assign("/login");
  }
  if (!response.ok) throw new ControlPlaneError((body as { message?: string } | undefined)?.message ?? response.statusText, response.status, body);
  return body as T;
}

async function requestBinary(path: string, init: RequestInit = {}): Promise<Blob> {
  const headers = new Headers(authHeaders(init.headers));
  const response = await fetch(`${API_URL}${path}`, { ...init, headers });
  if (response.status === 401) {
    persistToken(null);
    if (typeof window !== "undefined") window.location.assign("/login");
  }
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => undefined);
    throw new ControlPlaneError((body as { message?: string } | undefined)?.message ?? response.statusText, response.status, body);
  }
  return response.blob();
}

export const controlPlane = {
  async login(email: string, password: string) {
    const result = await request<{ accessToken: string }>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
    persistToken(result.accessToken);
    return result;
  },
  async register(email: string, password: string, organizationName: string) {
    const result = await request<{ accessToken: string }>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, password, organizationName }),
    });
    persistToken(result.accessToken);
    return result;
  },
  logout() { persistToken(null); },
  isAuthenticated() { return Boolean(restoreToken()); },
  projects: () => request<{ items: Array<{ id: string; name: string }> }>("/projects?page=1&pageSize=100"),
  createProject: (name: string, description?: string) => request<{ id: string; name: string }>("/projects", {
    method: "POST",
    body: JSON.stringify({ name, ...(description ? { description } : {}) }),
  }),
  bots: (projectId: string) => request<{ items: Array<{ id: string; name: string }> }>(`/bots?projectId=${encodeURIComponent(projectId)}&page=1&pageSize=100`),
  createBot: (projectId: string, name: string, description?: string) => request<{ id: string; name: string }>("/bots", {
    method: "POST",
    body: JSON.stringify({ projectId, name, ...(description ? { description } : {}) }),
  }),
  versions: (botId: string) => request<{ items: Array<BotVersion> }>(`/bots/${botId}/versions?page=1&pageSize=100`),
  saveVersion: (botId: string, canvas: Canvas, flowIr: FlowIr) => request<BotVersion>(`/bots/${botId}/versions`, { method: "POST", body: JSON.stringify({ canvas, flowIr }) }),
  run: (botId: string, version: string, text: string) => request<RunResult>(`/bots/${botId}/versions/${encodeURIComponent(version)}/run`, { method: "POST", body: JSON.stringify({ input: { text } }) }),
  draft: (botId: string) => request<BotDraft | null>(`/bots/${botId}/draft`),
  saveDraft: (botId: string, canvas: Canvas) =>
    request<BotDraft>(`/bots/${botId}/draft`, { method: "PUT", body: JSON.stringify({ canvas }) }),
  runDraft: (
    botId: string,
    text: string,
    options?: {
      sessionId?: string;
      variables?: Record<string, unknown>;
      attachments?: Array<{
        id: string;
        mimeType: string;
        filename?: string;
        sizeBytes?: number;
        source?: "inline" | "url" | "channel-media-id";
      }>;
    },
  ) =>
    request<RunResult>(`/bots/${botId}/draft/run`, {
      method: "POST",
      body: JSON.stringify({
        input: {
          text,
          ...(options?.attachments?.length ? { attachments: options.attachments } : {}),
        },
        ...(options?.sessionId ? { sessionId: options.sessionId } : {}),
        ...(options?.variables ? { variables: options.variables } : {}),
      }),
    }),
  publishDraft: (botId: string) =>
    request<BotVersion>(`/bots/${botId}/draft/publish`, { method: "POST", body: JSON.stringify({}) }),
  listDraftWaitingSessions: (botId: string) =>
    request<{ items: WaitingSessionItem[] }>(`/bots/${botId}/draft/waiting-sessions`),
  listKnowledgeBases: (projectId: string) =>
    request<{ items: KnowledgeBase[] }>(`/projects/${projectId}/knowledge-bases`),
  createKnowledgeBase: (projectId: string, name: string) =>
    request<KnowledgeBase>(`/projects/${projectId}/knowledge-bases`, {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  deleteKnowledgeBase: (kbId: string) =>
    request<void>(`/knowledge-bases/${kbId}`, { method: "DELETE" }),
  listKbDocuments: (kbId: string) =>
    request<{ items: KbDocument[] }>(`/knowledge-bases/${kbId}/documents`),
  ingestKbText: (kbId: string, text: string, filename?: string) =>
    request<KbDocument>(`/knowledge-bases/${kbId}/documents`, {
      method: "POST",
      body: JSON.stringify({ text, ...(filename ? { filename } : {}) }),
    }),
  deleteKbDocument: (kbId: string, docId: string) =>
    request<void>(`/knowledge-bases/${kbId}/documents/${docId}`, { method: "DELETE" }),
  retrieveKb: (kbId: string, query: string, topK?: number) =>
    request<{ items: Array<{ content: string; ordinal: number }> }>(`/knowledge-bases/${kbId}/retrieve`, {
      method: "POST",
      body: JSON.stringify({ query, ...(topK ? { topK } : {}) }),
    }),
  pluginsCatalog: () => request<{ items: PluginCatalogItem[] }>("/plugins/catalog"),
  exportVersion: (botId: string, version: string) =>
    requestBinary(`/bots/${botId}/versions/${encodeURIComponent(version)}/export`),
  exportDeployPack: (botId: string, version: string) =>
    requestBinary(`/bots/${botId}/versions/${encodeURIComponent(version)}/export-deploy`),
  importBundle: (botId: string, file: Blob) => {
    const form = new FormData();
    form.append("bundle", file, file instanceof File ? file.name : "bundle.zip");
    return request<BotVersion>(`/bots/${botId}/versions/import`, { method: "POST", body: form });
  },
  listSecrets: () => request<OrganizationSecretMeta[]>("/organizations/me/secrets"),
  upsertSecret: (name: string, value: string) =>
    request<OrganizationSecretMeta>(`/organizations/me/secrets/${encodeURIComponent(name)}`, {
      method: "PUT",
      body: JSON.stringify({ value }),
    }),
  deleteSecret: (name: string) =>
    request<void>(`/organizations/me/secrets/${encodeURIComponent(name)}`, { method: "DELETE" }),
};

export interface BotVersion { id: string; version: string; canvas: Canvas; flowIr: FlowIr }
export interface BotDraft {
  id: string;
  botId: string;
  schemaVersion: string;
  canvas: Canvas;
  createdAt: string;
  updatedAt: string;
}

export interface RunResult {
  schemaVersion: string;
  sessionId: string;
  status: "success" | "error" | "waiting";
  output?: { text?: string };
  error?: string;
  traceId?: string;
  nodeTraces?: Array<Record<string, unknown>> | Record<string, unknown>;
  variables?: Record<string, unknown>;
  route?: unknown;
  awaitExternal?: { token: string; reason: string; nodeId?: string };
  [key: string]: unknown;
}

/** HITL waiting session metadata (no full variables). */
export interface WaitingSessionItem {
  sessionId: string;
  reason: string;
  token: string;
  updatedAt: number;
  nodeId?: string;
}

/** Metadata only — never includes secret values (ADR-0009). */
export interface OrganizationSecretMeta {
  id: string;
  name: string;
  updatedAt: string;
}

/** Plugin node metadata from GET /plugins/catalog (no executable code). */
export interface PluginCatalogItem {
  type: string;
  label: string;
  description?: string;
  inputs: Array<{ name: string; label?: string; dataType?: string }>;
  outputs: Array<{ name: string; label?: string; dataType?: string }>;
  pluginId?: string;
  pluginVersion?: string;
}

export interface KnowledgeBase {
  id: string;
  projectId: string;
  name: string;
  embeddingModel: string;
  embeddingDims: number;
  createdAt: string;
  updatedAt: string;
}

export interface KbDocument {
  id: string;
  knowledgeBaseId: string;
  filename: string;
  mimeType: string;
  status: string;
  byteSize: number;
  error?: string;
  createdAt: string;
}
