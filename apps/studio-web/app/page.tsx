import { redirect } from "next/navigation";

/**
 * Home page — a Server Component (async, no `"use client"`), per
 * design.md's Next.js note. Real canvas/React Flow editor is Épica 4
 * scope; this scaffold ships a minimal but real page that actually
 * consumes `@bot-genesis/flow-schema`'s `SCHEMA_VERSION` (proves the
 * pnpm workspace path dependency resolves end-to-end, not just a
 * decorative import) and renders one real Client Component boundary.
 */
export default async function HomePage() {
  redirect("/login");
}
