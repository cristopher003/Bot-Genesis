"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";

import { controlPlane } from "../lib/control-plane-client";

function Mark() {
  return <span className="brand-mark" aria-hidden="true"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 12 12 4l8 8-8 8-8-8Z" /><path d="m9 12 2 2 4-5" /></svg></span>;
}

export function StudioShell({ children, crumbs = [] }: { children: ReactNode; crumbs?: string[] }) {
  const pathname = usePathname();
  const router = useRouter();
  const logout = () => { controlPlane.logout(); router.replace("/login"); };
  return <div className="shell">
    <aside className="sidebar" aria-label="Navegación principal">
      <Link href="/projects" className="brand"><Mark /><span>Bot Genesis</span></Link>
      <nav className="nav">
        <Link href="/projects" aria-current={pathname === "/projects" || pathname.startsWith("/projects/") ? "page" : undefined}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></svg><span>Proyectos</span></Link>
        <Link href="/settings/secrets" aria-current={pathname.startsWith("/settings/secrets") ? "page" : undefined}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg><span>Secretos</span></Link>
      </nav>
      <div className="sidebar-footer"><button className="button ghost" onClick={logout}><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10 17l5-5-5-5M15 12H3" /><path d="M21 3v18" /></svg>Cerrar sesión</button></div>
    </aside>
    <div className="main-area">
      <header className="header"><div className="breadcrumbs" aria-label="Ruta de navegación"><Link href="/projects">Studio</Link>{crumbs.map((crumb) => <span key={crumb}>/ {crumb}</span>)}</div><span className="status">Conectado</span></header>
      {children}
    </div>
  </div>;
}
