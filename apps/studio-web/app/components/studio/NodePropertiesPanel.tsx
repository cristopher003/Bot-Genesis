"use client";

import {
  createDefaultNodeRegistry,
  type NodeRegistry,
} from "@bot-genesis/node-definitions";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { controlPlane } from "../../lib/control-plane-client";

export type NodePropertiesPanelProps = {
  node: { id: string; type: string; data: Record<string, unknown> } | null;
  selectionCount: number;
  onChangeData: (nodeId: string, data: Record<string, unknown>) => void;
  registry?: NodeRegistry;
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function asNumberInput(value: unknown): string {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : "";
}

function sanitizeData(data: Record<string, unknown>): Record<string, unknown> {
  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined || value === null) continue;
    if (typeof value === "string" && value.trim() === "") continue;
    next[key] = value;
  }
  return next;
}

function patchData(
  node: { id: string; data: Record<string, unknown> },
  onChangeData: NodePropertiesPanelProps["onChangeData"],
  patch: Record<string, unknown>,
) {
  onChangeData(node.id, sanitizeData({ ...node.data, ...patch }));
}

function SchemaVersionField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="field">
      Versión de schema
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="2026-01"
        required
        aria-required="true"
      />
    </label>
  );
}

function EnvVarField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="NOMBRE_DE_VARIABLE"
        autoComplete="off"
        spellCheck={false}
      />
      <span className="field-hint">Solo el nombre de la variable de entorno (nunca el secreto).</span>
    </div>
  );
}

type LlmPresetId = "openai" | "azure-openai" | "ollama" | "openrouter" | "groq" | "custom";

const LLM_PRESETS: Record<
  Exclude<LlmPresetId, "custom">,
  { label: string; provider: string; baseUrl?: string; apiKeyEnvVar: string; modelHint: string }
> = {
  openai: {
    label: "OpenAI",
    provider: "openai",
    apiKeyEnvVar: "OPENAI_API_KEY",
    modelHint: "gpt-4.1-mini",
  },
  "azure-openai": {
    label: "Azure OpenAI",
    provider: "azure-openai",
    baseUrl: "https://YOUR_RESOURCE.openai.azure.com/openai/v1",
    apiKeyEnvVar: "AZURE_OPENAI_API_KEY",
    modelHint: "gpt-4o",
  },
  ollama: {
    label: "Ollama",
    provider: "ollama",
    baseUrl: "http://host.docker.internal:11434/v1",
    apiKeyEnvVar: "OLLAMA_API_KEY",
    modelHint: "llama3.2",
  },
  openrouter: {
    label: "OpenRouter",
    provider: "openrouter",
    baseUrl: "https://openrouter.ai/api/v1",
    apiKeyEnvVar: "OPENROUTER_API_KEY",
    modelHint: "openai/gpt-4.1-mini",
  },
  groq: {
    label: "Groq",
    provider: "groq",
    baseUrl: "https://api.groq.com/openai/v1",
    apiKeyEnvVar: "GROQ_API_KEY",
    modelHint: "llama-3.3-70b-versatile",
  },
};

function inferLlmPreset(data: Record<string, unknown>): LlmPresetId {
  const provider = asString(data.provider);
  const baseUrl = asString(data.baseUrl);
  for (const [id, preset] of Object.entries(LLM_PRESETS) as Array<
    [Exclude<LlmPresetId, "custom">, (typeof LLM_PRESETS)[Exclude<LlmPresetId, "custom">]]
  >) {
    if (provider === preset.provider && (preset.baseUrl ? baseUrl === preset.baseUrl : !baseUrl)) {
      return id;
    }
  }
  if (!provider) return "openai";
  return "custom";
}

function applyLlmPreset(
  node: { id: string; data: Record<string, unknown> },
  onChangeData: NodePropertiesPanelProps["onChangeData"],
  presetId: LlmPresetId,
) {
  if (presetId === "custom") {
    patchData(node, onChangeData, {
      schemaVersion: asString(node.data.schemaVersion) || "2026-01",
    });
    return;
  }
  const preset = LLM_PRESETS[presetId];
  patchData(node, onChangeData, {
    schemaVersion: asString(node.data.schemaVersion) || "2026-01",
    provider: preset.provider,
    // Empty string clears a previous preset's baseUrl (sanitize omits it).
    baseUrl: preset.baseUrl ?? "",
    apiKeyEnvVar: preset.apiKeyEnvVar,
    model: asString(node.data.model) || preset.modelHint,
  });
}

function LlmForm({
  node,
  onChangeData,
}: {
  node: { id: string; type: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
}) {
  const data = node.data;
  const presetId = inferLlmPreset(data);
  return (
    <div className="node-properties-form" aria-label="Configuración LLM">
      <p className="field-hint" role="note">
        Requiere API compatible con OpenAI Chat Completions (provider libre + URL base + variable de API key).
      </p>
      <label className="field">
        Preset
        <select
          aria-label="Preset LLM"
          value={presetId}
          onChange={(event) => applyLlmPreset(node, onChangeData, event.target.value as LlmPresetId)}
        >
          {(Object.keys(LLM_PRESETS) as Array<Exclude<LlmPresetId, "custom">>).map((id) => (
            <option key={id} value={id}>
              {LLM_PRESETS[id].label}
            </option>
          ))}
          <option value="custom">Custom</option>
        </select>
      </label>
      <SchemaVersionField
        value={asString(data.schemaVersion) || "2026-01"}
        onChange={(schemaVersion) => patchData(node, onChangeData, { schemaVersion })}
      />
      <label className="field">
        Proveedor
        <input
          value={asString(data.provider)}
          onChange={(event) => patchData(node, onChangeData, { provider: event.target.value })}
          placeholder="openai"
          required
          aria-required="true"
        />
      </label>
      <label className="field">
        Modelo
        <input
          value={asString(data.model)}
          onChange={(event) => patchData(node, onChangeData, { model: event.target.value })}
          placeholder={LLM_PRESETS.openai.modelHint}
          required
          aria-required="true"
        />
      </label>
      <label className="field">
        System prompt
        <textarea
          value={asString(data.systemPrompt)}
          onChange={(event) => patchData(node, onChangeData, { systemPrompt: event.target.value })}
          placeholder="Instrucciones del asistente"
        />
      </label>
      <label className="field">
        Temperatura
        <input
          type="number"
          min={0}
          max={2}
          step="0.1"
          value={asNumberInput(data.temperature)}
          onChange={(event) => {
            const raw = event.target.value;
            patchData(node, onChangeData, {
              temperature: raw === "" ? undefined : Number(raw),
            });
          }}
        />
      </label>
      <label className="field">
        Max tokens
        <input
          type="number"
          min={1}
          step={1}
          value={asNumberInput(data.maxTokens)}
          onChange={(event) => {
            const raw = event.target.value;
            patchData(node, onChangeData, {
              maxTokens: raw === "" ? undefined : Number(raw),
            });
          }}
        />
      </label>
      <label className="field">
        Top P
        <input
          type="number"
          min={0}
          max={1}
          step="0.05"
          value={asNumberInput(data.topP)}
          onChange={(event) => {
            const raw = event.target.value;
            patchData(node, onChangeData, {
              topP: raw === "" ? undefined : Number(raw),
            });
          }}
        />
      </label>
      <label className="checkbox-field">
        <input
          type="checkbox"
          checked={Boolean(data.stream)}
          onChange={(event) =>
            patchData(node, onChangeData, event.target.checked ? { stream: true } : { stream: undefined })
          }
        />
        Streaming
      </label>
      <label className="field">
        URL base
        <input
          value={asString(data.baseUrl)}
          onChange={(event) => patchData(node, onChangeData, { baseUrl: event.target.value })}
          placeholder="https://api.openai.com/v1"
        />
      </label>
      <EnvVarField
        id={`llm-apiKeyEnvVar-${node.id}`}
        label="Variable de API key"
        value={asString(data.apiKeyEnvVar)}
        onChange={(apiKeyEnvVar) => patchData(node, onChangeData, { apiKeyEnvVar })}
      />
    </div>
  );
}

function SttForm({
  node,
  onChangeData,
}: {
  node: { id: string; type: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
}) {
  const data = node.data;
  return (
    <div className="node-properties-form" aria-label="Configuración STT">
      <SchemaVersionField
        value={asString(data.schemaVersion) || "2026-01"}
        onChange={(schemaVersion) => patchData(node, onChangeData, { schemaVersion })}
      />
      <label className="field">
        Proveedor
        <input
          value={asString(data.provider)}
          onChange={(event) => patchData(node, onChangeData, { provider: event.target.value })}
          placeholder="deepgram"
          required
          aria-required="true"
        />
      </label>
      <label className="field">
        Modelo
        <input
          value={asString(data.model)}
          onChange={(event) => patchData(node, onChangeData, { model: event.target.value })}
          placeholder="whisper-1"
        />
      </label>
      <label className="field">
        Idioma
        <input
          value={asString(data.language)}
          onChange={(event) => patchData(node, onChangeData, { language: event.target.value })}
          placeholder="es-EC"
        />
      </label>
      <label className="field">
        Sample rate (Hz)
        <input
          type="number"
          min={8000}
          step={1}
          value={asNumberInput(data.sampleRateHz)}
          onChange={(event) => {
            const raw = event.target.value;
            patchData(node, onChangeData, {
              sampleRateHz: raw === "" ? undefined : Number(raw),
            });
          }}
        />
      </label>
      <EnvVarField
        id={`stt-apiKeyEnvVar-${node.id}`}
        label="Variable de API key"
        value={asString(data.apiKeyEnvVar)}
        onChange={(apiKeyEnvVar) => patchData(node, onChangeData, { apiKeyEnvVar })}
      />
    </div>
  );
}

function TtsForm({
  node,
  onChangeData,
}: {
  node: { id: string; type: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
}) {
  const data = node.data;
  return (
    <div className="node-properties-form" aria-label="Configuración TTS">
      <SchemaVersionField
        value={asString(data.schemaVersion) || "2026-01"}
        onChange={(schemaVersion) => patchData(node, onChangeData, { schemaVersion })}
      />
      <label className="field">
        Proveedor
        <input
          value={asString(data.provider)}
          onChange={(event) => patchData(node, onChangeData, { provider: event.target.value })}
          placeholder="openai"
          required
          aria-required="true"
        />
      </label>
      <label className="field">
        Modelo
        <input
          value={asString(data.model)}
          onChange={(event) => patchData(node, onChangeData, { model: event.target.value })}
          placeholder="tts-1"
          required
          aria-required="true"
        />
      </label>
      <label className="field">
        Voz
        <input
          value={asString(data.voice)}
          onChange={(event) => patchData(node, onChangeData, { voice: event.target.value })}
          placeholder="alloy"
          required
          aria-required="true"
        />
      </label>
      <label className="field">
        Idioma
        <input
          value={asString(data.language)}
          onChange={(event) => patchData(node, onChangeData, { language: event.target.value })}
          placeholder="es-EC"
        />
      </label>
      <label className="field">
        Formato
        <select
          value={asString(data.format) || ""}
          onChange={(event) =>
            patchData(node, onChangeData, {
              format: event.target.value === "" ? undefined : event.target.value,
            })
          }
        >
          <option value="">(por defecto)</option>
          <option value="mp3">mp3</option>
          <option value="wav">wav</option>
          <option value="ogg">ogg</option>
          <option value="pcm">pcm</option>
        </select>
      </label>
      <label className="field">
        Velocidad de habla
        <input
          type="number"
          min={0.25}
          max={4}
          step="0.05"
          value={asNumberInput(data.speakingRate)}
          onChange={(event) => {
            const raw = event.target.value;
            patchData(node, onChangeData, {
              speakingRate: raw === "" ? undefined : Number(raw),
            });
          }}
        />
      </label>
      <EnvVarField
        id={`tts-apiKeyEnvVar-${node.id}`}
        label="Variable de API key"
        value={asString(data.apiKeyEnvVar)}
        onChange={(apiKeyEnvVar) => patchData(node, onChangeData, { apiKeyEnvVar })}
      />
    </div>
  );
}

type HttpAuthType = "none" | "bearer" | "api-key-header";

function inferHttpAuthType(data: Record<string, unknown>): HttpAuthType {
  const auth = data.auth;
  if (auth && typeof auth === "object" && !Array.isArray(auth)) {
    const type = (auth as { type?: unknown }).type;
    if (type === "bearer" || type === "api-key-header") return type;
  }
  return "none";
}

function HttpAuthFields({
  node,
  onChangeData,
}: {
  node: { id: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
}) {
  const data = node.data;
  const authType = inferHttpAuthType(data);
  const auth = (
    data.auth && typeof data.auth === "object" && !Array.isArray(data.auth) ? data.auth : {}
  ) as Record<string, unknown>;

  function setAuthType(next: HttpAuthType) {
    if (next === "none") {
      patchData(node, onChangeData, { auth: undefined });
      return;
    }
    if (next === "bearer") {
      patchData(node, onChangeData, { auth: { type: "bearer", envVar: asString(auth.envVar) } });
      return;
    }
    patchData(node, onChangeData, {
      auth: {
        type: "api-key-header",
        envVar: asString(auth.envVar),
        headerName: asString(auth.headerName) || "X-Api-Key",
      },
    });
  }

  return (
    <>
      <label className="field">
        Autenticación declarativa
        <select
          value={authType}
          onChange={(event) => setAuthType(event.target.value as HttpAuthType)}
        >
          <option value="none">Ninguna (usar variable de autenticación heredada)</option>
          <option value="bearer">Bearer token</option>
          <option value="api-key-header">API key en header</option>
        </select>
      </label>
      {authType !== "none" ? (
        <div className="field">
          <label htmlFor={`http-auth-envvar-${node.id}`}>Variable de credencial</label>
          <input
            id={`http-auth-envvar-${node.id}`}
            value={asString(auth.envVar)}
            onChange={(event) =>
              patchData(node, onChangeData, {
                auth: { ...auth, type: authType, envVar: event.target.value },
              })
            }
            placeholder="NOMBRE_DE_VARIABLE"
            autoComplete="off"
            spellCheck={false}
          />
          <span className="field-hint">Solo el nombre de la variable de entorno (nunca el secreto).</span>
        </div>
      ) : null}
      {authType === "api-key-header" ? (
        <label className="field">
          Nombre del header
          <input
            value={asString(auth.headerName)}
            onChange={(event) =>
              patchData(node, onChangeData, {
                auth: { ...auth, type: authType, headerName: event.target.value },
              })
            }
            placeholder="X-Api-Key"
          />
        </label>
      ) : null}
    </>
  );
}

type HttpOutputMode = "replaceText" | "preserveText" | "storeBody";

function HttpOutputFields({
  node,
  onChangeData,
}: {
  node: { id: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
}) {
  const data = node.data;
  const outputMode = (asString(data.outputMode) || "replaceText") as HttpOutputMode;
  return (
    <>
      <label className="field">
        Modo de salida
        <select
          value={outputMode}
          onChange={(event) =>
            patchData(node, onChangeData, { outputMode: event.target.value as HttpOutputMode })
          }
        >
          <option value="replaceText">Reemplazar texto actual</option>
          <option value="preserveText">Conservar texto actual</option>
          <option value="storeBody">Guardar respuesta en variable</option>
        </select>
      </label>
      {outputMode === "storeBody" ? (
        <label className="field">
          Variable de salida
          <input
            value={asString(data.outputVariable)}
            onChange={(event) => patchData(node, onChangeData, { outputVariable: event.target.value })}
            placeholder="apiResult"
            required
            aria-required="true"
          />
        </label>
      ) : null}
    </>
  );
}

function HttpNetworkFields({
  node,
  onChangeData,
}: {
  node: { id: string; type: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
}) {
  const data = node.data;
  return (
    <>
      <label className="checkbox-field">
        <input
          type="checkbox"
          checked={Boolean(data.followRedirects)}
          onChange={(event) =>
            patchData(
              node,
              onChangeData,
              event.target.checked ? { followRedirects: true } : { followRedirects: undefined },
            )
          }
        />
        Seguir redirecciones
      </label>
      <label className="field">
        Máximo de redirecciones
        <input
          type="number"
          min={0}
          max={10}
          step={1}
          value={asNumberInput(data.maxRedirects)}
          onChange={(event) => {
            const raw = event.target.value;
            patchData(node, onChangeData, {
              maxRedirects: raw === "" ? undefined : Number(raw),
            });
          }}
        />
      </label>
      <label className="field">
        Tamaño máximo de respuesta (bytes)
        <input
          type="number"
          min={1}
          step={1}
          value={asNumberInput(data.maxResponseBytes)}
          onChange={(event) => {
            const raw = event.target.value;
            patchData(node, onChangeData, {
              maxResponseBytes: raw === "" ? undefined : Number(raw),
            });
          }}
        />
      </label>
      <label className="checkbox-field">
        <input
          type="checkbox"
          checked={Boolean(data.allowPrivateNetwork)}
          onChange={(event) =>
            patchData(
              node,
              onChangeData,
              event.target.checked ? { allowPrivateNetwork: true } : { allowPrivateNetwork: undefined },
            )
          }
        />
        Permitir red privada (solo desarrollo)
      </label>
    </>
  );
}

function HttpResponseMappingsField({
  node,
  onChangeData,
}: {
  node: { id: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
}) {
  const data = node.data;
  const [text, setText] = useState(() =>
    Array.isArray(data.responseMappings) && data.responseMappings.length > 0
      ? JSON.stringify(data.responseMappings, null, 2)
      : "",
  );
  const [error, setError] = useState<string>();

  useEffect(() => {
    setText(
      Array.isArray(data.responseMappings) && data.responseMappings.length > 0
        ? JSON.stringify(data.responseMappings, null, 2)
        : "",
    );
    setError(undefined);
  }, [node.id]);

  return (
    <label className="field">
      Mapeo de respuesta (JSON)
      <textarea
        value={text}
        onChange={(event) => {
          const raw = event.target.value;
          setText(raw);
          if (raw.trim() === "") {
            setError(undefined);
            patchData(node, onChangeData, { responseMappings: undefined });
            return;
          }
          try {
            const parsed: unknown = JSON.parse(raw);
            if (!Array.isArray(parsed)) {
              setError("El mapeo debe ser un arreglo de { path, variable }.");
              return;
            }
            setError(undefined);
            patchData(node, onChangeData, { responseMappings: parsed });
          } catch {
            setError("JSON de mapeo inválido.");
          }
        }}
        placeholder={'[\n  { "path": "data.id", "variable": "recordId" }\n]'}
      />
      {error ? <span className="field-error">{error}</span> : null}
      <span className="field-hint">Cada entrada extrae un path del cuerpo de la respuesta hacia una variable.</span>
    </label>
  );
}

function HttpToolForm({
  node,
  onChangeData,
}: {
  node: { id: string; type: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
}) {
  const data = node.data;
  const [headersText, setHeadersText] = useState(() =>
    data.headers && typeof data.headers === "object" ? JSON.stringify(data.headers, null, 2) : "",
  );
  const [bodyText, setBodyText] = useState(() => {
    if (data.body === undefined || data.body === null) return "";
    return typeof data.body === "string" ? data.body : JSON.stringify(data.body, null, 2);
  });
  const [headersError, setHeadersError] = useState<string>();
  const [bodyError, setBodyError] = useState<string>();

  useEffect(() => {
    setHeadersText(
      data.headers && typeof data.headers === "object" ? JSON.stringify(data.headers, null, 2) : "",
    );
    if (data.body === undefined || data.body === null) setBodyText("");
    else setBodyText(typeof data.body === "string" ? data.body : JSON.stringify(data.body, null, 2));
    setHeadersError(undefined);
    setBodyError(undefined);
  }, [node.id]);

  return (
    <div className="node-properties-form" aria-label="Configuración HTTP Tool">
      <SchemaVersionField
        value={asString(data.schemaVersion) || "2026-01"}
        onChange={(schemaVersion) => patchData(node, onChangeData, { schemaVersion })}
      />
      <label className="field">
        Método
        <select
          value={asString(data.method) || ""}
          onChange={(event) => patchData(node, onChangeData, { method: event.target.value })}
          required
          aria-required="true"
        >
          <option value="">Selecciona un método</option>
          <option value="GET">GET</option>
          <option value="POST">POST</option>
          <option value="PUT">PUT</option>
          <option value="PATCH">PATCH</option>
          <option value="DELETE">DELETE</option>
        </select>
      </label>
      <label className="field">
        URL
        <input
          value={asString(data.url)}
          onChange={(event) => patchData(node, onChangeData, { url: event.target.value })}
          placeholder="https://api.ejemplo.com/recurso"
          required
          aria-required="true"
        />
      </label>
      <label className="field">
        Timeout (ms)
        <input
          type="number"
          min={0}
          step={1}
          value={asNumberInput(data.timeoutMs)}
          onChange={(event) => {
            const raw = event.target.value;
            patchData(node, onChangeData, {
              timeoutMs: raw === "" ? undefined : Number(raw),
            });
          }}
        />
      </label>
      <EnvVarField
        id={`http-authEnvVar-${node.id}`}
        label="Variable de autenticación"
        value={asString(data.authEnvVar)}
        onChange={(authEnvVar) => patchData(node, onChangeData, { authEnvVar })}
      />
      <label className="field">
        Headers (JSON)
        <textarea
          value={headersText}
          onChange={(event) => {
            const text = event.target.value;
            setHeadersText(text);
            if (text.trim() === "") {
              setHeadersError(undefined);
              patchData(node, onChangeData, { headers: undefined });
              return;
            }
            try {
              const parsed: unknown = JSON.parse(text);
              if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
                setHeadersError("Los headers deben ser un objeto JSON.");
                return;
              }
              setHeadersError(undefined);
              patchData(node, onChangeData, { headers: parsed as Record<string, unknown> });
            } catch {
              setHeadersError("JSON de headers inválido.");
            }
          }}
          placeholder={'{\n  "Accept": "application/json"\n}'}
        />
        {headersError ? <span className="field-error">{headersError}</span> : null}
      </label>
      <label className="field">
        Body (JSON o texto)
        <textarea
          value={bodyText}
          onChange={(event) => {
            const text = event.target.value;
            setBodyText(text);
            if (text.trim() === "") {
              setBodyError(undefined);
              patchData(node, onChangeData, { body: undefined });
              return;
            }
            try {
              const parsed: unknown = JSON.parse(text);
              setBodyError(undefined);
              patchData(node, onChangeData, { body: parsed });
            } catch {
              setBodyError("JSON del body inválido.");
            }
          }}
          placeholder={'{\n  "hola": true\n}'}
        />
        {bodyError ? <span className="field-error">{bodyError}</span> : null}
        <span className="field-hint">JSON opcional (objeto, string o null).</span>
      </label>
      <HttpAuthFields node={node} onChangeData={onChangeData} />
      <HttpOutputFields node={node} onChangeData={onChangeData} />
      <HttpResponseMappingsField node={node} onChangeData={onChangeData} />
      <label className="field">
        Reintentos (maxRetries)
        <input
          type="number"
          min={0}
          max={5}
          step={1}
          value={asNumberInput(
            data.retry && typeof data.retry === "object"
              ? (data.retry as { maxRetries?: number }).maxRetries
              : undefined,
          )}
          onChange={(event) => {
            const raw = event.target.value;
            const maxRetries = raw === "" ? undefined : Number(raw);
            const prev =
              data.retry && typeof data.retry === "object"
                ? (data.retry as Record<string, unknown>)
                : {};
            patchData(node, onChangeData, {
              retry:
                maxRetries === undefined
                  ? Object.keys(prev).length <= 1
                    ? undefined
                    : { ...prev, maxRetries: undefined }
                  : { ...prev, maxRetries },
            });
          }}
        />
        <span className="field-hint">0–5. Reintenta 429/5xx con backoff (prioridad HTTP robusto).</span>
      </label>
      <label className="field">
        Ante error HTTP
        <select
          value={
            data.errorPolicy && typeof data.errorPolicy === "object"
              ? asString((data.errorPolicy as { onNonSuccess?: string }).onNonSuccess) || "fail"
              : "fail"
          }
          onChange={(event) => {
            const onNonSuccess = event.target.value;
            if (onNonSuccess === "fail") {
              patchData(node, onChangeData, { errorPolicy: undefined });
              return;
            }
            patchData(node, onChangeData, { errorPolicy: { onNonSuccess: "continue" } });
          }}
        >
          <option value="fail">Fallar el flujo (default)</option>
          <option value="continue">Continuar y guardar _httpStatus / _httpOk</option>
        </select>
      </label>
      <HttpNetworkFields node={node} onChangeData={onChangeData} />
    </div>
  );
}

type LiteralType = "string" | "number" | "boolean" | "null";
type OperandValue = { kind: "literal"; value: unknown } | { kind: "reference"; ref: Record<string, unknown> };
type ConditionValue = Record<string, unknown>;

function literalTypeOf(value: unknown): LiteralType {
  if (value === null) return "null";
  if (typeof value === "boolean") return "boolean";
  if (typeof value === "number") return "number";
  return "string";
}

function defaultForLiteralType(type: LiteralType): unknown {
  switch (type) {
    case "null":
      return null;
    case "boolean":
      return false;
    case "number":
      return 0;
    default:
      return "";
  }
}

function isOperand(value: unknown): value is OperandValue {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const kind = (value as { kind?: unknown }).kind;
  return kind === "literal" || kind === "reference";
}

function LiteralValueEditor({
  idPrefix,
  value,
  onChange,
}: {
  idPrefix: string;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const type = literalTypeOf(value);
  return (
    <div className="field-row">
      <select
        aria-label="Tipo de valor literal"
        value={type}
        onChange={(event) => onChange(defaultForLiteralType(event.target.value as LiteralType))}
      >
        <option value="string">Texto</option>
        <option value="number">Número</option>
        <option value="boolean">Booleano</option>
        <option value="null">Nulo</option>
      </select>
      {type === "string" && (
        <input
          aria-label="Valor literal"
          value={asString(value)}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {type === "number" && (
        <input
          aria-label="Valor literal"
          type="number"
          value={asNumberInput(value)}
          onChange={(event) => onChange(event.target.value === "" ? 0 : Number(event.target.value))}
        />
      )}
      {type === "boolean" && (
        <select
          aria-label="Valor literal"
          value={value ? "true" : "false"}
          onChange={(event) => onChange(event.target.value === "true")}
        >
          <option value="true">Verdadero</option>
          <option value="false">Falso</option>
        </select>
      )}
      {type === "null" && (
        <span className="field-hint" id={idPrefix}>
          (sin valor)
        </span>
      )}
    </div>
  );
}

const REFERENCE_SOURCES = [
  { value: "input", label: "Entrada original" },
  { value: "text", label: "Texto actual" },
  { value: "variables", label: "Variable" },
] as const;

function ReferenceEditor({
  idPrefix,
  ref: valueRef,
  onChange,
}: {
  idPrefix: string;
  ref: Record<string, unknown>;
  onChange: (ref: Record<string, unknown>) => void;
}) {
  const source = asString(valueRef.source) || "input";
  return (
    <div className="field-row">
      <select
        aria-label="Origen de la referencia"
        value={source}
        onChange={(event) => {
          const nextSource = event.target.value;
          onChange(nextSource === "variables" ? { source: nextSource, path: asString(valueRef.path) } : { source: nextSource });
        }}
      >
        {REFERENCE_SOURCES.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {source === "variables" && (
        <input
          id={idPrefix}
          aria-label="Ruta de la variable"
          value={asString(valueRef.path)}
          onChange={(event) => onChange({ source: "variables", path: event.target.value })}
          placeholder="cliente.nombre"
        />
      )}
    </div>
  );
}

/**
 * Structured editor for `@bot-genesis/flow-schema`'s `Operand` union
 * (`{ kind: "literal", value }` | `{ kind: "reference", ref }`) — the value
 * side of set_variable/switch and the left/right/operand slots of
 * if_else's Condition tree.
 */
function OperandEditor({
  idPrefix,
  operand,
  onChange,
}: {
  idPrefix: string;
  operand: unknown;
  onChange: (operand: OperandValue) => void;
}) {
  const safeOperand: OperandValue = isOperand(operand) ? operand : { kind: "literal", value: "" };
  return (
    <div className="operand-editor">
      <select
        aria-label="Tipo de operando"
        value={safeOperand.kind}
        onChange={(event) =>
          onChange(
            event.target.value === "reference"
              ? { kind: "reference", ref: { source: "input" } }
              : { kind: "literal", value: "" },
          )
        }
      >
        <option value="literal">Valor literal</option>
        <option value="reference">Referencia</option>
      </select>
      {safeOperand.kind === "literal" ? (
        <LiteralValueEditor
          idPrefix={`${idPrefix}-literal`}
          value={safeOperand.value}
          onChange={(value) => onChange({ kind: "literal", value })}
        />
      ) : (
        <ReferenceEditor
          idPrefix={`${idPrefix}-ref`}
          ref={safeOperand.ref}
          onChange={(ref) => onChange({ kind: "reference", ref })}
        />
      )}
    </div>
  );
}

const COMPARISON_OPS = ["eq", "neq", "lt", "lte", "gt", "gte", "contains", "starts_with", "ends_with", "in"] as const;
const UNARY_OPS = ["exists", "not", "is_truthy"] as const;
const GROUP_OPS = ["and", "or"] as const;
const OP_LABELS: Record<string, string> = {
  eq: "es igual a",
  neq: "no es igual a",
  lt: "es menor que",
  lte: "es menor o igual que",
  gt: "es mayor que",
  gte: "es mayor o igual que",
  contains: "contiene",
  starts_with: "empieza con",
  ends_with: "termina con",
  in: "está en",
  exists: "existe",
  not: "no cumple",
  is_truthy: "es verdadero (truthy)",
  and: "y (todas se cumplen)",
  or: "o (alguna se cumple)",
};

function isComparisonCondition(condition: ConditionValue): boolean {
  return (COMPARISON_OPS as readonly string[]).includes(asString(condition.op)) && isOperand(condition.left);
}

function isSimpleUnaryCondition(condition: ConditionValue): boolean {
  return (UNARY_OPS as readonly string[]).includes(asString(condition.op)) && isOperand(condition.operand);
}

/**
 * Structured editor for `Condition` — covers the comparison ops (left/right
 * Operand) and the unary ops when their operand is a plain Operand (not a
 * nested Condition). "and"/"or" and a "not" wrapping a nested Condition are
 * genuinely recursive trees; rather than build a full recursive tree editor
 * here, those fall back to a raw-JSON textarea (same pattern as HttpToolForm's
 * headers/body fields) so they stay fully editable without artificially
 * capping expression depth.
 */
function ConditionEditor({
  idPrefix,
  condition,
  onChange,
}: {
  idPrefix: string;
  condition: unknown;
  onChange: (condition: ConditionValue) => void;
}) {
  const safeCondition: ConditionValue =
    condition && typeof condition === "object" && !Array.isArray(condition)
      ? (condition as ConditionValue)
      : { op: "is_truthy", operand: { kind: "reference", ref: { source: "text" } } };
  const op = asString(safeCondition.op) || "is_truthy";
  const [jsonText, setJsonText] = useState(() => JSON.stringify(safeCondition, null, 2));
  const [jsonError, setJsonError] = useState<string>();
  const useJsonFallback = !isComparisonCondition(safeCondition) && !isSimpleUnaryCondition(safeCondition);

  // Resyncs only when the selected node changes (idPrefix encodes node.id) —
  // intentionally not depending on safeCondition, which would fight the
  // user's own keystrokes in the JSON textarea below on every render.
  useEffect(() => {
    setJsonText(JSON.stringify(safeCondition, null, 2));
    setJsonError(undefined);
  }, [idPrefix]);

  function setOp(nextOp: string) {
    if ((COMPARISON_OPS as readonly string[]).includes(nextOp)) {
      onChange({
        op: nextOp,
        left: isOperand(safeCondition.left) ? safeCondition.left : { kind: "reference", ref: { source: "text" } },
        right: isOperand((safeCondition as { right?: unknown }).right)
          ? (safeCondition as { right: unknown }).right
          : { kind: "literal", value: "" },
      });
      return;
    }
    if ((UNARY_OPS as readonly string[]).includes(nextOp)) {
      onChange({
        op: nextOp,
        operand: isOperand(safeCondition.operand) ? safeCondition.operand : { kind: "reference", ref: { source: "text" } },
      });
      return;
    }
    onChange({ op: nextOp, conditions: [{ op: "is_truthy", operand: { kind: "reference", ref: { source: "text" } } }] });
  }

  return (
    <div className="condition-editor" aria-label="Editor de condición">
      <label className="field">
        Operador
        <select value={op} onChange={(event) => setOp(event.target.value)}>
          <optgroup label="Comparación">
            {COMPARISON_OPS.map((candidate) => (
              <option key={candidate} value={candidate}>
                {OP_LABELS[candidate]}
              </option>
            ))}
          </optgroup>
          <optgroup label="Unario">
            {UNARY_OPS.map((candidate) => (
              <option key={candidate} value={candidate}>
                {OP_LABELS[candidate]}
              </option>
            ))}
          </optgroup>
          <optgroup label="Grupo">
            {GROUP_OPS.map((candidate) => (
              <option key={candidate} value={candidate}>
                {OP_LABELS[candidate]}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      {!useJsonFallback && isComparisonCondition(safeCondition) && (
        <>
          <div className="field">
            <span className="field-hint">Izquierda</span>
            <OperandEditor
              idPrefix={`${idPrefix}-left`}
              operand={safeCondition.left}
              onChange={(left) => onChange({ ...safeCondition, left })}
            />
          </div>
          <div className="field">
            <span className="field-hint">Derecha</span>
            <OperandEditor
              idPrefix={`${idPrefix}-right`}
              operand={(safeCondition as { right?: unknown }).right}
              onChange={(right) => onChange({ ...safeCondition, right })}
            />
          </div>
        </>
      )}
      {!useJsonFallback && isSimpleUnaryCondition(safeCondition) && (
        <div className="field">
          <span className="field-hint">Operando</span>
          <OperandEditor
            idPrefix={`${idPrefix}-operand`}
            operand={safeCondition.operand}
            onChange={(operand) => onChange({ ...safeCondition, operand })}
          />
        </div>
      )}
      {useJsonFallback && (
        <label className="field">
          Condición (JSON avanzado)
          <textarea
            value={jsonText}
            onChange={(event) => {
              const raw = event.target.value;
              setJsonText(raw);
              try {
                const parsed: unknown = JSON.parse(raw);
                if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
                  setJsonError("La condición debe ser un objeto JSON.");
                  return;
                }
                setJsonError(undefined);
                onChange(parsed as ConditionValue);
              } catch {
                setJsonError("JSON de condición inválido.");
              }
            }}
          />
          {jsonError ? <span className="field-error">{jsonError}</span> : null}
          <span className="field-hint">
            Operadores de grupo ("y"/"o") y condiciones anidadas se editan como JSON — ver esquema `condition` en
            flow-schema.
          </span>
        </label>
      )}
    </div>
  );
}

function TextResponseForm({
  node,
  onChangeData,
}: {
  node: { id: string; type: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
}) {
  const data = node.data;
  return (
    <div className="node-properties-form" aria-label="Configuración Text Response">
      <label className="field" htmlFor={`text-response-template-${node.id}`}>
        Plantilla
        <textarea
          id={`text-response-template-${node.id}`}
          value={asString(data.template)}
          onChange={(event) => patchData(node, onChangeData, { template: event.target.value })}
          placeholder="Hola {{variables.name}}. Escribe 1 o 2."
          required
          aria-required="true"
        />
      </label>
      <span className="field-hint">
        Texto fijo o con placeholders: {"{{input}}"}, {"{{text}}"}, {"{{variables.nombre}}"}. Sin LLM.
      </span>
    </div>
  );
}

function AwaitExternalForm({
  node,
  onChangeData,
}: {
  node: { id: string; type: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
}) {
  const data = node.data;
  return (
    <div className="node-properties-form" aria-label="Configuración Await External">
      <label className="field" htmlFor={`await-external-reason-${node.id}`}>
        Motivo (reason)
        <input
          id={`await-external-reason-${node.id}`}
          value={asString(data.reason)}
          onChange={(event) => patchData(node, onChangeData, { reason: event.target.value })}
          placeholder="human_review"
          required
          aria-required="true"
        />
      </label>
      <label className="field" htmlFor={`await-external-message-${node.id}`}>
        Mensaje al usuario (opcional)
        <textarea
          id={`await-external-message-${node.id}`}
          value={asString(data.message)}
          onChange={(event) => {
            const value = event.target.value;
            patchData(node, onChangeData, value ? { message: value } : { message: undefined });
          }}
          placeholder="Un agente continuará contigo en breve."
        />
      </label>
      <span className="field-hint">
        Termina el turno con <code>status: waiting</code>. Resume: mismo <code>sessionId</code> y{" "}
        <code>variables._awaitExternal: false</code> (+ payload).
      </span>
    </div>
  );
}

function RagRetrieveForm({
  node,
  onChangeData,
}: {
  node: { id: string; type: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
}) {
  const params = useParams<{ projectId?: string }>();
  const projectId = params?.projectId;
  const [bases, setBases] = useState<Array<{ id: string; name: string }>>([]);
  const data = node.data;

  useEffect(() => {
    if (!projectId) return;
    void controlPlane
      .listKnowledgeBases(projectId)
      .then((page) => setBases(page.items.map((item) => ({ id: item.id, name: item.name }))))
      .catch(() => setBases([]));
  }, [projectId]);

  return (
    <div className="node-properties-form" aria-label="Configuración Recuperar conocimiento">
      <label className="field" htmlFor={`rag-kb-${node.id}`}>
        Base de conocimiento
        {bases.length > 0 ? (
          <select
            id={`rag-kb-${node.id}`}
            value={asString(data.knowledgeBaseId)}
            onChange={(event) => patchData(node, onChangeData, { knowledgeBaseId: event.target.value })}
            required
            aria-required="true"
          >
            <option value="">Selecciona una base…</option>
            {bases.map((kb) => (
              <option key={kb.id} value={kb.id}>
                {kb.name}
              </option>
            ))}
          </select>
        ) : (
          <input
            id={`rag-kb-${node.id}`}
            value={asString(data.knowledgeBaseId)}
            onChange={(event) => patchData(node, onChangeData, { knowledgeBaseId: event.target.value })}
            placeholder="UUID de la base del proyecto"
            required
            aria-required="true"
          />
        )}
      </label>
      <label className="field" htmlFor={`rag-topk-${node.id}`}>
        Fragmentos a recuperar
        <input
          id={`rag-topk-${node.id}`}
          type="number"
          min={1}
          max={20}
          value={typeof data.topK === "number" ? data.topK : 4}
          onChange={(event) =>
            patchData(node, onChangeData, { topK: Number.parseInt(event.target.value, 10) || 4 })
          }
        />
      </label>
      <label className="field" htmlFor={`rag-query-${node.id}`}>
        Consulta (plantilla)
        <input
          id={`rag-query-${node.id}`}
          value={asString(data.queryTemplate) || "{{text}}"}
          onChange={(event) => patchData(node, onChangeData, { queryTemplate: event.target.value })}
          placeholder="{{text}}"
        />
      </label>
      <span className="field-hint">
        El resultado queda en el contexto del LLM. En el nodo LLM añade{" "}
        <code>{"{{variables._ragContext}}"}</code> al prompt de sistema.
      </span>
    </div>
  );
}

function ChannelResponseForm({
  node,
  onChangeData,
}: {
  node: { id: string; type: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
}) {
  const json = JSON.stringify({ messages: node.data.messages ?? [] }, null, 2);
  return (
    <div className="node-properties-form" aria-label="Configuración Channel Response">
      <label className="field" htmlFor={`channel-response-json-${node.id}`}>
        Mensajes (JSON)
        <textarea
          id={`channel-response-json-${node.id}`}
          value={json}
          rows={14}
          onChange={(event) => {
            try {
              const parsed = JSON.parse(event.target.value) as Record<string, unknown>;
              patchData(node, onChangeData, parsed);
            } catch {
              // ignore invalid JSON while typing
            }
          }}
        />
      </label>
      <span className="field-hint">
        kind: text | interactive | media. En api/webchat se usa el body como texto.
      </span>
    </div>
  );
}

function DelayForm({
  node,
  onChangeData,
}: {
  node: { id: string; type: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
}) {
  const data = node.data;
  return (
    <div className="node-properties-form" aria-label="Configuración Delay">
      <label className="field" htmlFor={`delay-ms-${node.id}`}>
        Duración (ms)
        <input
          id={`delay-ms-${node.id}`}
          type="number"
          min={0}
          max={300000}
          step={1}
          value={asNumberInput(data.durationMs)}
          onChange={(event) => {
            const raw = event.target.value;
            patchData(node, onChangeData, {
              durationMs: raw === "" ? undefined : Number(raw),
            });
          }}
          required
          aria-required="true"
        />
      </label>
      <span className="field-hint">Suspende solo esta ruta (máx. 300000 ms).</span>
    </div>
  );
}

function stringListFromData(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function ForkForm({
  node,
  onChangeData,
}: {
  node: { id: string; type: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
}) {
  const branches = stringListFromData(node.data.branches);
  return (
    <div className="node-properties-form" aria-label="Configuración Fork">
      <label className="field" htmlFor={`fork-branches-${node.id}`}>
        Ramas (una por línea)
        <textarea
          id={`fork-branches-${node.id}`}
          value={branches.join("\n")}
          onChange={(event) =>
            patchData(node, onChangeData, {
              branches: event.target.value
                .split("\n")
                .map((line) => line.trim())
                .filter(Boolean),
            })
          }
          required
          aria-required="true"
        />
      </label>
      <span className="field-hint">Todas las ramas se ejecutan en paralelo; cada una debe llegar a un Merge.</span>
    </div>
  );
}

function MergeForm({
  node,
  onChangeData,
}: {
  node: { id: string; type: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
}) {
  const inputs = stringListFromData(node.data.expectedInputs);
  return (
    <div className="node-properties-form" aria-label="Configuración Merge">
      <label className="field" htmlFor={`merge-inputs-${node.id}`}>
        Entradas esperadas (una por línea)
        <textarea
          id={`merge-inputs-${node.id}`}
          value={inputs.join("\n")}
          onChange={(event) =>
            patchData(node, onChangeData, {
              expectedInputs: event.target.value
                .split("\n")
                .map((line) => line.trim())
                .filter(Boolean),
              mode: "all",
            })
          }
          required
          aria-required="true"
        />
      </label>
      <span className="field-hint">Modo fixed: all (espera todas las entradas).</span>
    </div>
  );
}

function LoopForm({
  node,
  onChangeData,
}: {
  node: { id: string; type: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
}) {
  const data = node.data;
  return (
    <div className="node-properties-form" aria-label="Configuración Loop">
      <label className="field" htmlFor={`loop-max-${node.id}`}>
        Máx. iteraciones
        <input
          id={`loop-max-${node.id}`}
          type="number"
          min={1}
          max={100}
          step={1}
          value={asNumberInput(data.maxIterations)}
          onChange={(event) => {
            const raw = event.target.value;
            patchData(node, onChangeData, {
              maxIterations: raw === "" ? undefined : Number(raw),
            });
          }}
          required
          aria-required="true"
        />
      </label>
      <p className="field-hint" role="note">
        Mientras la condición se cumpla y no se alcance el tope, sigue por <code>body</code>; si no, por{" "}
        <code>done</code>. Conecta el final del body de vuelta al Loop.
      </p>
      <IfElseForm node={node} onChangeData={onChangeData} />
    </div>
  );
}

function SubflowForm({
  node,
  onChangeData,
}: {
  node: { id: string; type: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
}) {
  const data = node.data;
  const json = JSON.stringify(
    {
      schemaVersion: data.schemaVersion ?? "2026-01",
      nodes: data.nodes ?? [],
      edges: data.edges ?? [],
      maxDepth: data.maxDepth ?? 3,
    },
    null,
    2,
  );
  return (
    <div className="node-properties-form" aria-label="Configuración Subflow">
      <label className="field" htmlFor={`subflow-json-${node.id}`}>
        Flow anidado (JSON)
        <textarea
          id={`subflow-json-${node.id}`}
          value={json}
          rows={12}
          onChange={(event) => {
            try {
              const parsed = JSON.parse(event.target.value) as Record<string, unknown>;
              patchData(node, onChangeData, parsed);
            } catch {
              // keep typing invalid JSON; do not patch until valid
            }
          }}
        />
      </label>
      <span className="field-hint">Máx. 20 nodos; profundidad maxDepth 1–5 (default 3).</span>
    </div>
  );
}

function SetVariableForm({
  node,
  onChangeData,
}: {
  node: { id: string; type: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
}) {
  const data = node.data;
  return (
    <div className="node-properties-form" aria-label="Configuración Set Variable">
      <div className="field">
        <label htmlFor={`set-variable-name-${node.id}`}>Nombre de la variable</label>
        <input
          id={`set-variable-name-${node.id}`}
          value={asString(data.name)}
          onChange={(event) => patchData(node, onChangeData, { name: event.target.value })}
          placeholder="cliente.nombre"
          pattern="^[A-Za-z_][A-Za-z0-9_.]*$"
          required
          aria-required="true"
        />
        <span className="field-hint">Letras, números, "_" y "." — debe empezar con letra o "_".</span>
      </div>
      <div className="field">
        <span className="field-hint">Valor a asignar</span>
        <OperandEditor
          idPrefix={`set-variable-value-${node.id}`}
          operand={data.value}
          onChange={(value) => patchData(node, onChangeData, { value })}
        />
      </div>
    </div>
  );
}

function IfElseForm({
  node,
  onChangeData,
}: {
  node: { id: string; type: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
}) {
  const data = node.data;
  return (
    <div className="node-properties-form" aria-label="Configuración If / Else">
      <p className="field-hint" role="note">
        Evalúa la condición: la ruta "true" se sigue cuando se cumple, "false" en caso contrario. Ambas rutas deben
        conectarse en el lienzo.
      </p>
      <ConditionEditor
        idPrefix={`if-else-condition-${node.id}`}
        condition={data.condition}
        onChange={(condition) => patchData(node, onChangeData, { condition })}
      />
    </div>
  );
}

type SwitchCase = { route: string; equals: unknown };

function isSwitchCase(value: unknown): value is SwitchCase {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value) && "route" in (value as object);
}

function SwitchForm({
  node,
  onChangeData,
}: {
  node: { id: string; type: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
}) {
  const data = node.data;
  const cases: SwitchCase[] = Array.isArray(data.cases)
    ? data.cases.filter(isSwitchCase).map((item) => ({ route: asString(item.route), equals: item.equals }))
    : [];

  function setCases(next: SwitchCase[]) {
    patchData(node, onChangeData, { cases: next });
  }

  function updateCase(index: number, patch: Partial<SwitchCase>) {
    setCases(cases.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)));
  }

  function removeCase(index: number) {
    setCases(cases.filter((_, itemIndex) => itemIndex !== index));
  }

  function addCase() {
    setCases([...cases, { route: "", equals: "" }]);
  }

  return (
    <div className="node-properties-form" aria-label="Configuración Switch">
      <p className="field-hint" role="note">
        Compara el valor contra cada caso en orden; si ninguno coincide se usa la ruta implícita "default". Los
        nombres de caso no pueden llamarse "default". Cada ruta declarada debe conectarse en el lienzo.
      </p>
      <div className="field">
        <span className="field-hint">Valor a comparar</span>
        <OperandEditor
          idPrefix={`switch-value-${node.id}`}
          operand={data.value}
          onChange={(value) => patchData(node, onChangeData, { value })}
        />
      </div>
      <div className="switch-cases" aria-label="Casos del switch">
        <span className="field-hint">Casos</span>
        {cases.map((item, index) => (
          <div className="switch-case-row" key={index}>
            <input
              aria-label={`Nombre del caso ${index + 1}`}
              value={item.route}
              onChange={(event) => updateCase(index, { route: event.target.value })}
              placeholder="caso_a"
              pattern="^[A-Za-z_][A-Za-z0-9_-]*$"
            />
            <LiteralValueEditor
              idPrefix={`switch-case-${node.id}-${index}`}
              value={item.equals}
              onChange={(value) => updateCase(index, { equals: value })}
            />
            <button
              type="button"
              className="button secondary"
              onClick={() => removeCase(index)}
              aria-label={`Eliminar caso ${index + 1}`}
            >
              Eliminar
            </button>
          </div>
        ))}
        <button type="button" className="button secondary" onClick={addCase}>
          Añadir caso
        </button>
      </div>
    </div>
  );
}

function PluginConfigForm({
  node,
  onChangeData,
}: {
  node: { id: string; type: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
}) {
  const [text, setText] = useState(() => JSON.stringify(node.data ?? {}, null, 2));
  const [error, setError] = useState<string>();

  useEffect(() => {
    setText(JSON.stringify(node.data ?? {}, null, 2));
    setError(undefined);
  }, [node.id, node.data]);

  return (
    <div className="field">
      <p className="muted">
        Nodo de plugin. Configura `data` como JSON. La ejecución hosted del playground no carga
        plugins; usa standalone con `BOT_GENESIS_PLUGIN_DIRS`.
      </p>
      <label htmlFor={`plugin-config-${node.id}`}>Config JSON</label>
      <textarea
        id={`plugin-config-${node.id}`}
        rows={10}
        value={text}
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          try {
            const parsed = JSON.parse(next || "{}") as unknown;
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
              setError("El config debe ser un objeto JSON");
              return;
            }
            setError(undefined);
            onChangeData(node.id, parsed as Record<string, unknown>);
          } catch {
            setError("JSON inválido");
          }
        }}
        spellCheck={false}
      />
      {error ? <small className="error">{error}</small> : null}
    </div>
  );
}

function ProviderForm({
  node,
  onChangeData,
  isPlugin,
}: {
  node: { id: string; type: string; data: Record<string, unknown> };
  onChangeData: NodePropertiesPanelProps["onChangeData"];
  isPlugin?: boolean;
}) {
  if (isPlugin) {
    return <PluginConfigForm node={node} onChangeData={onChangeData} />;
  }
  switch (node.type) {
    case "llm":
      return <LlmForm node={node} onChangeData={onChangeData} />;
    case "stt":
      return <SttForm node={node} onChangeData={onChangeData} />;
    case "tts":
      return <TtsForm node={node} onChangeData={onChangeData} />;
    case "http_tool":
      return <HttpToolForm node={node} onChangeData={onChangeData} />;
    case "text_response":
      return <TextResponseForm node={node} onChangeData={onChangeData} />;
    case "await_external":
      return <AwaitExternalForm node={node} onChangeData={onChangeData} />;
    case "rag_retrieve":
      return <RagRetrieveForm node={node} onChangeData={onChangeData} />;
    case "channel_response":
      return <ChannelResponseForm node={node} onChangeData={onChangeData} />;
    case "delay":
      return <DelayForm node={node} onChangeData={onChangeData} />;
    case "fork":
      return <ForkForm node={node} onChangeData={onChangeData} />;
    case "merge":
      return <MergeForm node={node} onChangeData={onChangeData} />;
    case "loop":
      return <LoopForm node={node} onChangeData={onChangeData} />;
    case "subflow":
      return <SubflowForm node={node} onChangeData={onChangeData} />;
    case "set_variable":
      return <SetVariableForm node={node} onChangeData={onChangeData} />;
    case "if_else":
      return <IfElseForm node={node} onChangeData={onChangeData} />;
    case "switch":
      return <SwitchForm node={node} onChangeData={onChangeData} />;
    default:
      return null;
  }
}

export function NodePropertiesPanel({
  node,
  selectionCount,
  onChangeData,
  registry = createDefaultNodeRegistry(),
}: NodePropertiesPanelProps) {
  if (selectionCount === 0 || !node) {
    return (
      <aside className="editor-panel node-properties" aria-label="Propiedades del nodo">
        <h2>Propiedades</h2>
        <div className="node-properties-empty">Selecciona un nodo para editar sus propiedades.</div>
      </aside>
    );
  }

  if (selectionCount > 1) {
    return (
      <aside className="editor-panel node-properties" aria-label="Propiedades del nodo">
        <h2>Propiedades</h2>
        <div className="node-properties-empty">
          Hay varios nodos seleccionados. Selecciona un solo nodo para editar sus propiedades.
        </div>
      </aside>
    );
  }

  const definition = registry.get(node.type);
  const label = definition?.label ?? node.type;
  const isChatIo = node.type === "chat_input" || node.type === "chat_output";
  const isPlugin = definition?.category === "plugin";

  return (
    <aside className="editor-panel node-properties" aria-label="Propiedades del nodo">
      <div className="node-properties-header">
        <h2>Propiedades</h2>
        <strong>{label}</strong>
        <small>{node.type}</small>
      </div>
      {isChatIo ? (
        <p className="muted" data-testid="chat-io-no-provider-form">
          Este nodo no requiere configuración de proveedor. Puedes dejar sus datos vacíos.
        </p>
      ) : (
        <ProviderForm node={node} onChangeData={onChangeData} isPlugin={isPlugin} />
      )}
    </aside>
  );
}
