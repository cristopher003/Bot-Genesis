"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

import { controlPlane } from "../lib/control-plane-client";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(undefined);
    setPending(true);
    try {
      if (mode === "login") await controlPlane.login(String(form.get("email")), String(form.get("password")));
      else await controlPlane.register(String(form.get("email")), String(form.get("password")), String(form.get("organizationName")));
      router.replace("/projects");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo completar la autenticación");
    } finally {
      setPending(false);
    }
  }
  return <main className="auth-page"><a className="skip-link" href="#auth-form">Saltar al formulario</a><section className="auth-card" aria-labelledby="auth-title">
    <div className="brand"><span className="brand-mark" aria-hidden="true">BG</span><span>Bot Genesis Studio</span></div>
    <p className="eyebrow">Construye agentes con claridad</p><h1 id="auth-title">{mode === "login" ? "Bienvenido de nuevo" : "Crea tu espacio de trabajo"}</h1><p className="muted">{mode === "login" ? "Accede a tus proyectos y flujos." : "Empieza a diseñar tu primer agente visual."}</p>
    <div className="tabs" role="tablist" aria-label="Autenticación"><button className="tab" role="tab" aria-selected={mode === "login"} aria-controls="auth-form" onClick={() => setMode("login")}>Iniciar sesión</button><button className="tab" role="tab" aria-selected={mode === "register"} aria-controls="auth-form" onClick={() => setMode("register")}>Registro</button></div>
    <form id="auth-form" onSubmit={submit}>
      {mode === "register" && <label className="field">Nombre de organización<input name="organizationName" autoComplete="organization" required minLength={1} maxLength={200} /></label>}
      <label className="field">Email<input name="email" type="email" autoComplete="email" required /></label>
      <label className="field">Contraseña<input name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "register" ? 12 : undefined} /></label>
      {mode === "register" && <p className="muted">Usa al menos 12 caracteres.</p>}
      <button className="button full" disabled={pending}>{pending ? "Procesando…" : mode === "login" ? "Iniciar sesión" : "Crear cuenta"}</button>
      <p className="sr-only" aria-live="polite">{pending ? "Procesando credenciales" : ""}</p>{error && <p className="feedback error" role="alert">{error}</p>}
    </form>
  </section></main>;
}
