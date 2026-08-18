"use client";

import { useState } from "react";

/**
 * Client Component (interactive — needs `useState`/event handlers, hence
 * the explicit `"use client"` directive per design.md's Next.js note).
 * Real logic is deferred to Épica 4's React Flow canvas; this scaffold-era
 * placeholder demonstrates the Server/Client Component boundary with a
 * genuinely interactive (not decorative) counter.
 */
export function NodeCountBadge({ initialCount }: { initialCount: number }) {
  const [count, setCount] = useState(initialCount);

  return (
    <button type="button" onClick={() => setCount((current) => current + 1)}>
      Nodes in canvas: {count}
    </button>
  );
}
