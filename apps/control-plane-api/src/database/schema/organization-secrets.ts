import { pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

import { organizations } from "./organizations.js";

/**
 * Org-scoped vault rows (ADR-0009): only ciphertext at rest. Plaintext exists
 * only in memory when upserting or when building the playground secretOverlay.
 */
export const organizationSecrets = pgTable(
  "organization_secrets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    ciphertext: text("ciphertext").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [unique("organization_secrets_org_id_name_uidx").on(table.organizationId, table.name)],
);

export type OrganizationSecretRow = typeof organizationSecrets.$inferSelect;
export type NewOrganizationSecretRow = typeof organizationSecrets.$inferInsert;
