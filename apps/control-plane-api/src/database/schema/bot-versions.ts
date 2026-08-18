import type { Canvas, FlowIr } from "@bot-genesis/flow-schema";
import { jsonb, pgTable, timestamp, unique, uuid, varchar } from "drizzle-orm/pg-core";

import { bots } from "./bots.js";

/**
 * IMMUTABLE once created (specs/domain-model): no repository update method and
 * no PATCH/DELETE route exist. `updated_at` is present only because
 * domain-model requires it on EVERY entity table — for this table it will
 * always equal `created_at`.
 *
 * `canvas`/`flow_ir` are `jsonb` typed by flow-schema's GENERATED types and
 * gated at write time by its Ajv validators (see BotVersionsService.create).
 * `schema_version` is DERIVED from the validated `canvas.schemaVersion`, never
 * client-supplied; `version` MUST equal `flow_ir.version`.
 */
export const botVersions = pgTable(
  "bot_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    botId: uuid("bot_id")
      .notNull()
      .references(() => bots.id, { onDelete: "cascade" }),
    // semver, e.g. "1.0.0" — matches flow.ir.schema.json's ^\d+\.\d+\.\d+$
    version: varchar("version", { length: 32 }).notNull(),
    // flow-schema wire-format version, e.g. "2026-01" (calendar-tagged)
    schemaVersion: varchar("schema_version", { length: 16 }).notNull(),
    canvas: jsonb("canvas").$type<Canvas>().notNull(),
    flowIr: jsonb("flow_ir").$type<FlowIr>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [unique("bot_versions_bot_id_version_unique").on(table.botId, table.version)],
);

export type BotVersionRow = typeof botVersions.$inferSelect;
export type NewBotVersionRow = typeof botVersions.$inferInsert;
