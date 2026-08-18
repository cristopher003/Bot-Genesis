import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { projects } from "./projects.js";

/**
 * NOTE: no denormalized `organization_id`. Tenancy is derived through
 * `projects.organization_id` via an EXISTS predicate in the same statement —
 * see design.md "Tenant isolation enforced by org-scoped repository queries".
 */
export const bots = pgTable("bots", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type BotRow = typeof bots.$inferSelect;
export type NewBotRow = typeof bots.$inferInsert;
