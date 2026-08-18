import type { Bot } from "@bot-genesis/shared-types";
import type { BotRow } from "../database/schema/index.js";

/** Pure function, no DI. Field-by-field, NEVER spread. */
export function toBotDto(row: BotRow): Bot {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
