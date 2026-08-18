import Link from "next/link";

export default function NotFound() {
  return <main className="auth-page"><section className="auth-card"><p className="eyebrow">Error 404</p><h1>Esta ruta no existe</h1><p className="muted">Puede que el proyecto se haya movido o que la dirección sea incorrecta.</p><Link className="button full" href="/projects">Volver a proyectos</Link></section></main>;
}
