import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import type * as schema from "./schema/index.js";

/**
 * STRING tokens, not `Symbol()`. Under ts-jest ESM a module can be
 * instantiated more than once across test contexts, and `Symbol("DRIZZLE")`
 * from two instances are NOT equal — the DI container would then fail to
 * resolve with a confusing "Nest can't resolve dependency" error. String
 * tokens are identity-stable, greppable, and print readably in that error.
 */
export const DRIZZLE = "DRIZZLE" as const;
export const PG_POOL = "PG_POOL" as const;

/** The single typed client shape every repository injects. */
export type DrizzleClient = NodePgDatabase<typeof schema>;
