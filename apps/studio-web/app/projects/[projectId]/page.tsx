"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { StudioShell } from "../../components/StudioShell";
import { controlPlane, type KnowledgeBase, type KbDocument } from "../../lib/control-plane-client";

export default function ProjectPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [bots, setBots] = useState<Array<{ id: string; name: string }>>([]);
  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBase[]>([]);
  const [selectedKb, setSelectedKb] = useState<KnowledgeBase>();
  const [documents, setDocuments] = useState<KbDocument[]>([]);
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [kbName, setKbName] = useState("");
  const [ingestText, setIngestText] = useState("");
  const [kbBusy, setKbBusy] = useState(false);

  const refreshKbs = useCallback(async () => {
    const page = await controlPlane.listKnowledgeBases(projectId);
    setKnowledgeBases(page.items);
    return page.items;
  }, [projectId]);

  useEffect(() => {
    Promise.all([controlPlane.bots(projectId), controlPlane.listKnowledgeBases(projectId)])
      .then(([botsPage, kbPage]) => {
        setBots(botsPage.items);
        setKnowledgeBases(kbPage.items);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Error al cargar"))
      .finally(() => setLoading(false));
  }, [projectId]);

  useEffect(() => {
    if (!selectedKb) {
      setDocuments([]);
      return;
    }
    controlPlane
      .listKbDocuments(selectedKb.id)
      .then((page) => setDocuments(page.items))
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Error al listar docs"));
  }, [selectedKb]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setCreating(true);
    setError(undefined);
    try {
      const bot = await controlPlane.createBot(
        projectId,
        String(form.get("name")),
        String(form.get("description") || ""),
      );
      setBots((items) => [bot, ...items]);
      setOpen(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo crear el bot");
    } finally {
      setCreating(false);
    }
  }

  async function createKb() {
    if (!kbName.trim()) return;
    setKbBusy(true);
    setError(undefined);
    try {
      const kb = await controlPlane.createKnowledgeBase(projectId, kbName.trim());
      setKbName("");
      const items = await refreshKbs();
      setSelectedKb(items.find((item) => item.id === kb.id) ?? kb);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo crear la KB");
    } finally {
      setKbBusy(false);
    }
  }

  async function ingest() {
    if (!selectedKb || !ingestText.trim()) return;
    setKbBusy(true);
    setError(undefined);
    try {
      await controlPlane.ingestKbText(selectedKb.id, ingestText.trim(), "studio.txt");
      setIngestText("");
      const page = await controlPlane.listKbDocuments(selectedKb.id);
      setDocuments(page.items);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo indexar el texto");
    } finally {
      setKbBusy(false);
    }
  }

  return (
    <StudioShell crumbs={["Proyectos", "Bots"]}>
      <main id="main-content" className="page">
        <div className="page-header">
          <div>
            <p className="eyebrow">Proyecto</p>
            <h1>Bots</h1>
            <p className="muted">Diseña, versiona y prueba tus flujos.</p>
          </div>
          <button className="button" onClick={() => setOpen(true)}>
            Nuevo bot
          </button>
        </div>
        <p className="sr-only" aria-live="polite">
          {loading ? "Cargando bots" : ""}
        </p>
        {error && (
          <p className="feedback error" role="alert">
            {error}
          </p>
        )}
        {loading ? (
          <div className="grid" aria-label="Cargando bots">
            {[1, 2].map((item) => (
              <div className="card" key={item}>
                Cargando bot…
              </div>
            ))}
          </div>
        ) : bots.length ? (
          <div className="grid">
            {bots.map((bot) => (
              <Link
                className="card card-link"
                key={bot.id}
                href={`/projects/${projectId}/bots/${bot.id}`}
              >
                <p className="eyebrow">Bot</p>
                <h2>{bot.name}</h2>
                <p className="muted">
                  Abrir Studio <span aria-hidden="true">→</span>
                </p>
              </Link>
            ))}
          </div>
        ) : (
          <section className="empty">
            <strong>Este proyecto está listo</strong>
            <span>Crea un bot para construir su flujo visual.</span>
            <button className="button" onClick={() => setOpen(true)}>
              Crear bot
            </button>
          </section>
        )}

        <section className="card" style={{ marginTop: "2rem", padding: "1.25rem" }} aria-labelledby="kb-heading">
          <h2 id="kb-heading">Bases de conocimiento</h2>
          <p className="muted">
            Indexa texto para que el bot responda con tu contenido. En el Studio usa el nodo{" "}
            <strong>Recuperar conocimiento</strong>. Necesitas{" "}
            <Link href="/settings/secrets">OPENAI_API_KEY en Secretos</Link>.
          </p>
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "1rem", alignItems: "end" }}>
            <label className="field" style={{ flex: "1 1 220px", margin: 0 }}>
              Nombre de la base
              <input
                value={kbName}
                onChange={(event) => setKbName(event.target.value)}
                placeholder="p. ej. FAQ productos"
                aria-label="Nombre de la knowledge base"
              />
            </label>
            <button className="button" type="button" disabled={kbBusy || !kbName.trim()} onClick={() => void createKb()}>
              Crear base
            </button>
          </div>
          {loading ? (
            <p className="muted" aria-busy="true">
              Cargando bases de conocimiento…
            </p>
          ) : knowledgeBases.length === 0 ? (
            <section className="empty" style={{ margin: 0 }}>
              <strong>Todavía no hay bases de conocimiento</strong>
              <span>Crea una para que el bot responda con tus documentos.</span>
            </section>
          ) : (
            <ul style={{ listStyle: "none", padding: 0 }}>
              {knowledgeBases.map((kb) => (
                <li key={kb.id} style={{ marginBottom: "0.5rem" }}>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => setSelectedKb(kb)}
                    aria-pressed={selectedKb?.id === kb.id}
                  >
                    {kb.name} · <code>{kb.id.slice(0, 8)}…</code>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selectedKb ? (
            <div style={{ marginTop: "1rem" }}>
              <p>
                Seleccionada: <strong>{selectedKb.name}</strong>
              </p>
              <p className="muted" style={{ fontSize: "0.9rem" }}>
                ID: <code>{selectedKb.id}</code>{" "}
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => void navigator.clipboard.writeText(selectedKb.id)}
                >
                  Copiar ID
                </button>
              </p>
              <label className="field" htmlFor="kb-ingest-text">
                Texto a indexar
                <textarea
                  id="kb-ingest-text"
                  rows={6}
                  value={ingestText}
                  onChange={(event) => setIngestText(event.target.value)}
                  placeholder="Pega FAQ, políticas, catálogo…"
                />
              </label>
              <button
                className="button"
                type="button"
                style={{ marginTop: "0.5rem" }}
                disabled={kbBusy || !ingestText.trim()}
                onClick={() => void ingest()}
              >
                {kbBusy ? "Indexando…" : "Indexar texto"}
              </button>
              <ul className="muted" style={{ marginTop: "1rem" }}>
                {documents.map((doc) => (
                  <li key={doc.id}>
                    {doc.filename} · {doc.status}
                    {doc.error ? ` · ${doc.error}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>

        {open && (
          <div className="dialog-backdrop" role="presentation">
            <form
              className="dialog"
              onSubmit={create}
              role="dialog"
              aria-modal="true"
              aria-labelledby="bot-dialog-title"
            >
              <h2 id="bot-dialog-title">Nuevo bot</h2>
              <label className="field">
                Nombre del bot
                <input name="name" autoFocus required maxLength={200} />
              </label>
              <label className="field">
                Descripción <span className="muted">(opcional)</span>
                <textarea name="description" maxLength={2000} />
              </label>
              <div className="dialog-actions">
                <button className="button secondary" type="button" onClick={() => setOpen(false)}>
                  Cancelar
                </button>
                <button className="button" disabled={creating}>
                  {creating ? "Creando…" : "Crear bot"}
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </StudioShell>
  );
}
