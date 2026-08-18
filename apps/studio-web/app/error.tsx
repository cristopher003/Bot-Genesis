"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="auth-page"><section className="auth-card"><p className="eyebrow">No pudimos cargar Studio</p><h1>Ocurrió un error inesperado</h1><p className="muted">Tu trabajo guardado no se ha modificado. Inténtalo de nuevo.</p><button className="button full" onClick={reset}>Reintentar</button></section></main>;
}
