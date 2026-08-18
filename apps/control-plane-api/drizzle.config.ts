import { defineConfig } from "drizzle-kit";

/**
 * drizzle-kit CLI config. This file is loaded by drizzle-kit's OWN bundler,
 * outside the Nest DI container — there is no `ConfigService` in scope, so the
 * raw `process.env` read below is the single sanctioned exception to this
 * repo's "ConfigService, never process.env" rule. It is also UNUSED by the
 * only command we script (`generate` performs a pure TS-schema -> SQL diff and
 * never connects); it exists solely to satisfy the config type and to make
 * ad-hoc `drizzle-kit studio` work locally.
 */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/database/schema/index.ts",
  out: "./drizzle",
  strict: true,
  verbose: true,
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://botgenesis:botgenesis@localhost:5432/botgenesis",
  },
});
