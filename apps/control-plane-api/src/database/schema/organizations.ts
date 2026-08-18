import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Root of the tenancy hierarchy. Created only by the `POST /auth/register`
 * bootstrap — there is deliberately no create/delete route (see
 * specs/control-plane-crud). `id` defaults to `gen_random_uuid()`, which is
 * built into Postgres core since 13 — pgvector/pgvector:pg17 has it, so NO
 * `CREATE EXTENSION pgcrypto` is required anywhere in this change.
 */
export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type OrganizationRow = typeof organizations.$inferSelect;
export type NewOrganizationRow = typeof organizations.$inferInsert;
