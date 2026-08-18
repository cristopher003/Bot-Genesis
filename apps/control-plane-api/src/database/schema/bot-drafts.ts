import type { Canvas } from "@bot-genesis/flow-schema";
import { jsonb, pgTable, timestamp, unique, uuid, varchar } from "drizzle-orm/pg-core";

import { bots } from "./bots.js";

/** Mutable working copy. Published BotVersion rows remain immutable. */
export const botDrafts = pgTable(
  "bot_drafts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    botId: uuid("bot_id")
      .notNull()
      .references(() => bots.id, { onDelete: "cascade" }),
    schemaVersion: varchar("schema_version", { length: 16 }).notNull(),
    canvas: jsonb("canvas").$type<Canvas>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [unique("bot_drafts_bot_id_unique").on(table.botId)],
);

export type BotDraftRow = typeof botDrafts.$inferSelect;
