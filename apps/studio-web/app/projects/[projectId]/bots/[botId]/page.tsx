"use client";

import type { Canvas } from "@bot-genesis/flow-schema";
// `canvas-compiler` subpath, not the package root — the root barrel also
// re-exports validators.ts's Node-only Ajv setup (`node:module`), which
// breaks webpack's client bundle for this "use client" page. See the same
// note in StudioEditor.tsx.
import { getCanvasDiagnostics } from "@bot-genesis/flow-schema/canvas-compiler";
import {
  createDefaultNodeRegistry,
  definitionsFromPluginCatalog,
  type NodeRegistry,
} from "@bot-genesis/node-definitions";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { StudioShell } from "../../../../components/StudioShell";
import { StudioEditor } from "../../../../components/studio/StudioEditor";
import {
  controlPlane,
  ControlPlaneError,
  type BotDraft,
  type BotVersion,
  type RunResult,
  type WaitingSessionItem,
} from "../../../../lib/control-plane-client";

const emptyCanvas = (id: string): Canvas => ({
  schemaVersion: "2026-01",
  canvasId: id,
  nodes: [],
  edges: [],
});

/**
 * Pre-save validation using the exact same compiler diagnostics the backend
 * would hit on save/publish (fan-out, cycles, missing switch default,
 * unconnected if_else/switch routes, etc.) — surfaces the error in Studio
 * BEFORE round-tripping to the API, per design.md's "Studio ... bloquea
 * persistencia inválida sin autocorrección". `flowId`/`version` are
 * placeholders only used by the compiler's own format checks; the backend
 * assigns the real ones on save.
 */
function firstCanvasDiagnosticMessage(canvas: Canvas, registry: NodeRegistry): string | undefined {
  const diagnostics = getCanvasDiagnostics(canvas, { flowId: "draft", version: "0.0.0", registry });
  return diagnostics[0]?.message;
}

function formatError(reason: unknown, fallback: string): string {
  if (reason instanceof ControlPlaneError && reason.body && typeof reason.body === "object") {
    const body = reason.body as {
      message?: string;
      field?: string;
      details?: Array<{ message?: string; field?: string; path?: string }>;
    };
    const detail = body.details?.[0];
    const location = body.field ?? detail?.field ?? detail?.path;
    return [body.message ?? reason.message, location ? `Campo: ${location}` : undefined, detail?.message]
      .filter((part, index, all) => Boolean(part) && all.indexOf(part) === index)
      .join(" — ");
  }
  return reason instanceof Error ? reason.message : fallback;
}

export default function BotStudioPage() {
  const { botId } = useParams<{ botId: string }>();
  const [draftCanvas, setDraftCanvas] = useState<Canvas>(() => emptyCanvas(botId));
  const [draft, setDraft] = useState<BotDraft | null>(null);
  const [versions, setVersions] = useState<BotVersion[]>([]);
  const [selected, setSelected] = useState<BotVersion>();
  const [view, setView] = useState<"draft" | "version">("draft");
  const [message, setMessage] = useState<string>();
  const [text, setText] = useState("");
  const [playgroundSessionId, setPlaygroundSessionId] = useState(() => crypto.randomUUID());
  const [playgroundAttachments, setPlaygroundAttachments] = useState<
    Array<{ id: string; mimeType: string; filename?: string; sizeBytes?: number; source: "inline" }>
  >([]);
  const [result, setResult] = useState<RunResult>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportingDeploy, setExportingDeploy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [registry, setRegistry] = useState<NodeRegistry>(() => createDefaultNodeRegistry());
  const [resumeVariablesText, setResumeVariablesText] = useState(
    () => JSON.stringify({ _awaitExternal: false, externalResult: "aprobado" }, null, 2),
  );
  const [resumeAck, setResumeAck] = useState("continuar");
  const [resumeError, setResumeError] = useState<string>();
  const [waitingQueue, setWaitingQueue] = useState<WaitingSessionItem[]>([]);
  const [waitingQueueLoading, setWaitingQueueLoading] = useState(false);
  const [hitlPanelOpen, setHitlPanelOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);

  const refreshWaitingQueue = useCallback(async () => {
    setWaitingQueueLoading(true);
    try {
      const page = await controlPlane.listDraftWaitingSessions(botId);
      setWaitingQueue(page.items);
    } catch {
      // Non-fatal: queue is best-effort for operators.
      setWaitingQueue([]);
    } finally {
      setWaitingQueueLoading(false);
    }
  }, [botId]);

  useEffect(() => {
    Promise.all([
      controlPlane.versions(botId),
      controlPlane.draft(botId),
      controlPlane.pluginsCatalog().catch(() => ({ items: [] })),
    ])
      .then(([versionPage, storedDraft, catalog]) => {
        setVersions(versionPage.items);
        setSelected(versionPage.items[0]);
        setDraft(storedDraft);
        setDraftCanvas(storedDraft?.canvas ?? versionPage.items[0]?.canvas ?? emptyCanvas(botId));
        setRegistry(createDefaultNodeRegistry(definitionsFromPluginCatalog(catalog.items)));
      })
      .catch((reason) => setMessage(formatError(reason, "No se pudo cargar Studio")))
      .finally(() => setLoading(false));
  }, [botId]);

  useEffect(() => {
    if (loading || view !== "draft") return;
    void refreshWaitingQueue();
  }, [botId, loading, refreshWaitingQueue, view]);

  const persistDraft = useCallback(
    async (canvas: Canvas, announce = true) => {
      const diagnosticMessage = firstCanvasDiagnosticMessage(canvas, registry);
      if (diagnosticMessage) {
        setMessage(`No se puede guardar: ${diagnosticMessage}`);
        throw new Error(diagnosticMessage);
      }
      setSaving(true);
      try {
        const saved = await controlPlane.saveDraft(botId, canvas);
        setDraft(saved);
        setDraftCanvas(saved.canvas);
        setDirty(false);
        if (announce) setMessage("Borrador guardado");
        return saved;
      } catch (reason) {
        setMessage(formatError(reason, "No se pudo guardar el borrador"));
        throw reason;
      } finally {
        setSaving(false);
      }
    },
    [botId, registry],
  );

  useEffect(() => {
    if (loading || view !== "draft" || !dirty) return;
    const timer = window.setTimeout(() => void persistDraft(draftCanvas, false).catch(() => undefined), 900);
    return () => window.clearTimeout(timer);
  }, [draftCanvas, dirty, loading, persistDraft, view]);

  async function runDraft() {
    setRunning(true);
    setMessage(undefined);
    setResult(undefined);
    setResumeError(undefined);
    try {
      if (dirty || !draft) await persistDraft(draftCanvas, false);
      const inputText =
        text.trim() ||
        playgroundAttachments[0]?.filename ||
        (playgroundAttachments[0] ? `[attachment:${playgroundAttachments[0].id}]` : "");
      setResult(
        await controlPlane.runDraft(botId, inputText, {
          sessionId: playgroundSessionId,
          ...(playgroundAttachments.length ? { attachments: playgroundAttachments } : {}),
        }),
      );
      void refreshWaitingQueue();
    } catch (reason) {
      setMessage(formatError(reason, "No se pudo ejecutar el borrador"));
    } finally {
      setRunning(false);
    }
  }

  async function resumeAwait() {
    setResumeError(undefined);
    let variables: Record<string, unknown>;
    try {
      const parsed = JSON.parse(resumeVariablesText || "{}") as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        setResumeError("Las variables deben ser un objeto JSON");
        return;
      }
      variables = parsed as Record<string, unknown>;
    } catch {
      setResumeError("JSON de variables inválido");
      return;
    }
    setRunning(true);
    setMessage(undefined);
    try {
      if (dirty || !draft) await persistDraft(draftCanvas, false);
      const next = await controlPlane.runDraft(botId, resumeAck.trim() || "continuar", {
        sessionId: playgroundSessionId,
        variables,
      });
      setResult(next);
      setMessage(next.status === "waiting" ? "Sigue en espera" : "Espera reanudada");
      if (next.status !== "waiting") setHitlPanelOpen(false);
      void refreshWaitingQueue();
    } catch (reason) {
      setMessage(formatError(reason, "No se pudo reanudar la espera"));
    } finally {
      setRunning(false);
    }
  }

  function selectWaitingSession(item: WaitingSessionItem) {
    setPlaygroundSessionId(item.sessionId);
    setHitlPanelOpen(true);
    setResumeError(undefined);
    setResumeVariablesText(
      JSON.stringify({ _awaitExternal: false, externalResult: "aprobado" }, null, 2),
    );
    setResumeAck("continuar");
    setResult({
      schemaVersion: "2026-01",
      sessionId: item.sessionId,
      status: "waiting",
      output: { text: `Sesión en cola: ${item.reason}` },
      awaitExternal: {
        token: item.token,
        reason: item.reason,
        ...(item.nodeId ? { nodeId: item.nodeId } : {}),
      },
    });
    setMessage(`Sesión seleccionada ${item.sessionId.slice(0, 8)}…`);
  }

  function newConversation() {
    setPlaygroundSessionId(crypto.randomUUID());
    setResult(undefined);
    setText("");
    setPlaygroundAttachments([]);
    setResumeError(undefined);
    setResumeVariablesText(JSON.stringify({ _awaitExternal: false, externalResult: "aprobado" }, null, 2));
    setResumeAck("continuar");
    setHitlPanelOpen(false);
    if (attachmentInputRef.current) attachmentInputRef.current.value = "";
    setMessage("Nueva conversación — la sesión anterior ya no se reutiliza");
  }

  function onPlaygroundFilesSelected(files: FileList | null) {
    if (!files?.length) {
      setPlaygroundAttachments([]);
      return;
    }
    const next = Array.from(files).slice(0, 5).map((file, index) => ({
      id: `play-${Date.now()}-${index}`,
      mimeType: file.type || "application/octet-stream",
      filename: file.name,
      sizeBytes: file.size,
      source: "inline" as const,
    }));
    setPlaygroundAttachments(next);
  }

  async function publishDraft() {
    setPublishing(true);
    setMessage(undefined);
    try {
      if (dirty || !draft) await persistDraft(draftCanvas, false);
      const published = await controlPlane.publishDraft(botId);
      setVersions((current) => [published, ...current.filter((item) => item.id !== published.id)]);
      setSelected(published);
      setMessage(`Publicado como ${published.version}`);
    } catch (reason) {
      setMessage(formatError(reason, "No se pudo publicar"));
    } finally {
      setPublishing(false);
    }
  }

  async function exportSelected() {
    if (!selected) return;
    setExporting(true);
    try {
      const blob = await controlPlane.exportVersion(botId, selected.version);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `bot-${botId}-${selected.version}.zip`;
      anchor.click();
      URL.revokeObjectURL(url);
      setMessage(`Exportado ${selected.version}`);
    } catch (reason) {
      setMessage(formatError(reason, "No se pudo exportar"));
    } finally {
      setExporting(false);
    }
  }

  async function exportDeployPack() {
    if (!selected) return;
    setExportingDeploy(true);
    try {
      const blob = await controlPlane.exportDeployPack(botId, selected.version);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `bot-${botId}-${selected.version}-deploy.zip`;
      anchor.click();
      URL.revokeObjectURL(url);
      setMessage(`Paquete de despliegue exportado (${selected.version})`);
    } catch (reason) {
      setMessage(formatError(reason, "No se pudo generar el paquete de despliegue"));
    } finally {
      setExportingDeploy(false);
    }
  }

  async function importBundle(file?: File) {
    if (!file) return;
    setImporting(true);
    try {
      const imported = await controlPlane.importBundle(botId, file);
      setVersions((current) => [imported, ...current]);
      setSelected(imported);
      setMessage(`Importado como ${imported.version}`);
    } catch (reason) {
      setMessage(formatError(reason, "No se pudo importar el bundle"));
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  const displayedCanvas = view === "version" && selected ? selected.canvas : draftCanvas;
  const traces = result?.nodeTraces;

  return (
    <StudioShell crumbs={["Proyectos", "Editor"]}>
      <main id="main-content" className="studio-page">
        <div className="studio-title">
          <div>
            <p className="eyebrow">Studio</p>
            <h1>Constructor visual</h1>
            <span className={`status ${dirty ? "dirty" : ""}`}>
              {view === "version"
                ? `Versión publicada ${selected?.version ?? ""}`
                : dirty
                  ? "Guardando borrador…"
                  : draft
                    ? "Borrador sincronizado"
                    : "Borrador nuevo"}
            </span>
          </div>
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
            <button className="button secondary" onClick={() => void persistDraft(draftCanvas).catch(() => undefined)} disabled={saving || view !== "draft"}>
              {saving ? "Guardando…" : "Guardar borrador"}
            </button>
            <button className="button" onClick={publishDraft} disabled={publishing || view !== "draft"}>
              {publishing ? "Publicando…" : "Publicar nueva versión"}
            </button>
            <button className="button secondary" onClick={exportSelected} disabled={!selected || exporting}>
              {exporting ? "Exportando…" : "Exportar versión"}
            </button>
            <button
              className="button secondary"
              onClick={exportDeployPack}
              disabled={!selected || exportingDeploy}
              title="Bundle + docker-compose.yml + .env.example + README + input.example.json"
            >
              {exportingDeploy ? "Generando…" : "Exportar paquete de despliegue"}
            </button>
            <button className="button secondary" onClick={() => fileInputRef.current?.click()} disabled={importing}>
              {importing ? "Importando…" : "Importar bundle"}
            </button>
            <input ref={fileInputRef} type="file" accept=".zip,application/zip" hidden onChange={(event) => void importBundle(event.target.files?.[0])} />
          </div>
        </div>

        {message && <p className="feedback" role="alert">{message}</p>}
        {loading ? (
          <section className="empty">Cargando editor…</section>
        ) : (
          <div className="editor-layout">
            <StudioEditor
              registry={registry}
              canvas={displayedCanvas}
              onChange={(next) => {
                if (view === "version") {
                  setMessage("Copia esta versión al borrador antes de editarla.");
                  return;
                }
                setDraftCanvas(next);
                setDirty(true);
              }}
            />
            <aside className="editor-panel playground">
              <h2>Playground</h2>
              <p className="muted">Ejecuta el borrador sin crear una versión.</p>
              <p className="muted">
                Los nodos de plugin se diseñan aquí; la ejecución hosted no los carga. Usa standalone con{" "}
                <code>BOT_GENESIS_PLUGIN_DIRS</code>.
              </p>
              <div className="version-list" aria-label="Versiones publicadas">
                <button aria-pressed={view === "draft"} onClick={() => setView("draft")}>Borrador</button>
                {versions.map((version) => (
                  <button
                    key={version.id}
                    aria-pressed={view === "version" && selected?.id === version.id}
                    onClick={() => {
                      setSelected(version);
                      setView("version");
                      setMessage(undefined);
                    }}
                  >
                    {version.version}
                  </button>
                ))}
              </div>
              {view === "version" && selected && (
                <button
                  className="button secondary"
                  onClick={() => {
                    setDraftCanvas(selected.canvas);
                    setView("draft");
                    setDirty(true);
                    setMessage(`Versión ${selected.version} copiada al borrador`);
                  }}
                >
                  Copiar versión al borrador
                </button>
              )}
              <div className="messages" aria-live="polite">
                <div
                  className="hitl-queue"
                  data-testid="hitl-waiting-queue"
                  style={{
                    marginBottom: "0.75rem",
                    paddingBottom: "0.75rem",
                    borderBottom: "1px solid var(--border, #ccc)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                    <strong>Cola HITL</strong>
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() => void refreshWaitingQueue()}
                      disabled={waitingQueueLoading || view !== "draft"}
                      aria-label="Actualizar cola HITL"
                    >
                      {waitingQueueLoading ? "Actualizando…" : "Actualizar"}
                    </button>
                  </div>
                  <p className="muted" style={{ fontSize: "0.8rem", margin: "0.25rem 0 0.5rem" }}>
                    Sesiones draft en espera (`{botId}:0.0.0`). Standalone/WA usan su propio store.
                  </p>
                  {waitingQueue.length === 0 ? (
                    <p className="muted" style={{ fontSize: "0.85rem", margin: 0 }}>
                      Sin sesiones waiting.
                    </p>
                  ) : (
                    <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                      {waitingQueue.map((item) => (
                        <li key={item.sessionId} style={{ marginBottom: "0.35rem" }}>
                          <button
                            type="button"
                            className="button secondary"
                            style={{ width: "100%", textAlign: "left" }}
                            onClick={() => selectWaitingSession(item)}
                            aria-label={`Seleccionar sesión waiting ${item.sessionId}`}
                          >
                            <code>{item.sessionId.slice(0, 8)}…</code> · {item.reason}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {result ? (
                  <div className="bubble">
                    <strong>Estado: {result.status}</strong>
                    <p>{result.output?.text ?? result.error ?? "Sin salida textual"}</p>
                    {result.awaitExternal && (
                      <p>
                        <strong>Await:</strong> {result.awaitExternal.reason}
                        {" · token "}
                        <code>{result.awaitExternal.token}</code>
                      </p>
                    )}
                    {(result.status === "waiting" || hitlPanelOpen) && (
                      <div
                        className="hitl-panel"
                        data-testid="hitl-resume-panel"
                        style={{
                          marginTop: "0.75rem",
                          paddingTop: "0.75rem",
                          borderTop: "1px solid var(--border, #ccc)",
                        }}
                      >
                        <strong>Agente (HITL)</strong>
                        <p className="muted" style={{ fontSize: "0.85rem", margin: "0.25rem 0 0.5rem" }}>
                          Reanuda la sesión playground seleccionada (o elegida en la cola).
                        </p>
                        <label className="field" htmlFor="hitl-variables">
                          Variables de resume (JSON)
                          <textarea
                            id="hitl-variables"
                            rows={6}
                            value={resumeVariablesText}
                            onChange={(event) => {
                              setResumeVariablesText(event.target.value);
                              setResumeError(undefined);
                            }}
                            spellCheck={false}
                          />
                        </label>
                        <label className="field" htmlFor="hitl-ack" style={{ marginTop: "0.5rem" }}>
                          Mensaje ack
                          <input
                            id="hitl-ack"
                            value={resumeAck}
                            onChange={(event) => setResumeAck(event.target.value)}
                            placeholder="continuar"
                          />
                        </label>
                        {resumeError ? (
                          <p className="error" role="alert" style={{ margin: "0.35rem 0" }}>
                            {resumeError}
                          </p>
                        ) : null}
                        <button
                          type="button"
                          className="button"
                          style={{ marginTop: "0.5rem" }}
                          onClick={() => void resumeAwait()}
                          disabled={view !== "draft" || running}
                          aria-label="Reanudar espera externa"
                        >
                          {running ? "Reanudando…" : "Reanudar espera"}
                        </button>
                      </div>
                    )}
                    {traces && (
                      <ol aria-label="Recorrido de nodos">
                        {(Array.isArray(traces) ? traces : Object.entries(traces).map(([nodeId, trace]) => ({ nodeId, trace }))).map((trace, index) => (
                          <li key={index}>{JSON.stringify(trace)}</li>
                        ))}
                      </ol>
                    )}
                    {result.variables && <p><strong>Variables:</strong> {JSON.stringify(result.variables)}</p>}
                    {result.route !== undefined && <p><strong>Ruta:</strong> {JSON.stringify(result.route)}</p>}
                    <details>
                      <summary>Detalles técnicos{result.traceId ? ` · traceId ${result.traceId}` : ""}</summary>
                      <pre>{JSON.stringify(result, null, 2)}</pre>
                    </details>
                  </div>
                ) : (
                  <div className="bubble">La respuesta del borrador aparecerá aquí.</div>
                )}
              </div>
              <div className="composer">
                <p className="muted" style={{ margin: "0 0 0.5rem", fontSize: "0.85rem" }}>
                  Sesión playground: <code>{playgroundSessionId.slice(0, 8)}…</code>
                </p>
                <label className="sr-only" htmlFor="playground-text">Mensaje de prueba</label>
                <textarea id="playground-text" value={text} onChange={(event) => setText(event.target.value)} placeholder="Escribe un mensaje para probar el flujo" />
                <label className="field" htmlFor="playground-attachments" style={{ marginTop: "0.5rem" }}>
                  Adjuntos (metadata)
                  <input
                    ref={attachmentInputRef}
                    id="playground-attachments"
                    type="file"
                    multiple
                    onChange={(event) => onPlaygroundFilesSelected(event.target.files)}
                  />
                </label>
                {playgroundAttachments.length > 0 ? (
                  <ul className="muted" style={{ margin: "0.25rem 0 0.5rem", paddingLeft: "1.25rem", fontSize: "0.85rem" }}>
                    {playgroundAttachments.map((item) => (
                      <li key={item.id}>
                        {item.filename ?? item.id} · {item.mimeType}
                        {typeof item.sizeBytes === "number" ? ` · ${item.sizeBytes} B` : ""}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted" style={{ margin: "0.25rem 0 0.5rem", fontSize: "0.8rem" }}>
                    Opcional: adjunta un archivo para poblar <code>variables._attachments</code> (no se suben bytes).
                  </p>
                )}
                <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                  <button
                    className="button"
                    onClick={runDraft}
                    disabled={view !== "draft" || running || (!text.trim() && playgroundAttachments.length === 0)}
                  >
                    {running ? "Ejecutando…" : "Ejecutar borrador"}
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={newConversation}
                    disabled={view !== "draft" || running}
                  >
                    Nueva conversación
                  </button>
                </div>
              </div>
            </aside>
          </div>
        )}
      </main>
    </StudioShell>
  );
}
