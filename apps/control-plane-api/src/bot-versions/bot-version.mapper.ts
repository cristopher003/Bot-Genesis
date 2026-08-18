import type { BotVersion } from "@bot-genesis/shared-types";
import type { BotVersionRow } from "../database/schema/index.js";

/** Pure function, no DI. Field-by-field, NEVER spread. */
export function toBotVersionDto(row: BotVersionRow): BotVersion {
  return {
    id: row.id,
    botId: row.botId,
    version: row.version,
    schemaVersion: row.schemaVersion,
    canvas: row.canvas,
    flowIr: row.flowIr,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
