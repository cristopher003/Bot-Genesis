"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";

import { StudioShell } from "../components/StudioShell";
import { controlPlane } from "../lib/control-plane-client";

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>([]);
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => { controlPlane.projects().then((result) => setProjects(result.items)).catch((reason) => setError(reason.message)).finally(() => setLoading(false)); }, []);
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setCreating(true); setError(undefined);
    try { const project = await controlPlane.createProject(String(form.get("name")), String(form.get("description") || "")); setProjects((items) => [project, ...items]); setOpen(false); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo crear el proyecto"); } finally { setCreating(false); }
  }
  return <StudioShell crumbs={["Proyectos"]}><main id="main-content" className="page"><div className="page-header"><div><p className="eyebrow">Workspace</p><h1>Proyectos</h1><p className="muted">Organiza los bots de tu organización.</p></div><button className="button" onClick={() => setOpen(true)}>Nuevo proyecto</button></div>
    <p className="sr-only" aria-live="polite">{loading ? "Cargando proyectos" : ""}</p>{error && <p className="feedback error" role="alert">{error}</p>}
    {loading ? <div className="grid" aria-label="Cargando proyectos">{[1, 2, 3].map((item) => <div className="card" key={item}><strong>Cargando proyecto…</strong><p className="muted">Preparando tu espacio</p></div>)}</div> : projects.length ? <div className="grid">{projects.map((project) => <Link className="card card-link" key={project.id} href={`/projects/${project.id}`} aria-label={project.name}><p className="eyebrow">Proyecto</p><h2>{project.name}</h2><p className="muted">Abrir bots y versiones <span aria-hidden="true">→</span></p></Link>)}</div> : <section className="empty"><strong>Aún no tienes proyectos</strong><span>Crea uno para comenzar a construir tu primer bot.</span><button className="button" onClick={() => setOpen(true)}>Crear proyecto</button></section>}
    {open && <div className="dialog-backdrop" role="presentation"><form className="dialog" onSubmit={create} role="dialog" aria-modal="true" aria-labelledby="project-dialog-title"><h2 id="project-dialog-title">Nuevo proyecto</h2><label className="field">Nombre del proyecto<input name="name" autoFocus required maxLength={200} /></label><label className="field">Descripción <span className="muted">(opcional)</span><textarea name="description" maxLength={2000} /></label><div className="dialog-actions"><button className="button secondary" type="button" onClick={() => setOpen(false)}>Cancelar</button><button className="button" disabled={creating}>{creating ? "Creando…" : "Crear proyecto"}</button></div></form></div>}
  </main></StudioShell>;
}
