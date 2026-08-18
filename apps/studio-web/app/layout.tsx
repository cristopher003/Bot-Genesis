import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Bot Genesis Studio",
  description: "Visual bot/agent studio — export-first architecture (ADR-0002).",
};

/**
 * Root layout — a Server Component (no `"use client"`), per design.md's
 * "Next.js: App Router, Server Components default" note. Renders once per
 * request on the server; ships zero client JS on its own.
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
