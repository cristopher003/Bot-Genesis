import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { organizations } from "./organizations.js";

/**
 * `email` is UNIQUE GLOBALLY (not per-org): `POST /auth/login` has no
 * organization selector, so a credential must resolve to exactly one user.
 * Emails are lowercased at the DTO boundary (see auth/dto/*.dto.ts) — that is
 * the case-insensitivity mechanism; no `citext` extension is used because it
 * would require hand-written DDL (forbidden by specs/persistence-migrations).
 *
 * There is NO `role` column: RBAC is an explicit out-of-scope item. The
 * registration "owner" is a description of the bootstrap, not persisted
 * authority.
 */
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  email: text("email").notNull().unique(),
  // argon2id PHC string, e.g. `$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>`.
  // NEVER selected outside users.repository.ts#findCredentialsByEmail.
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
