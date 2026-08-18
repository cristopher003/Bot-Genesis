import type { BotDraftRow } from "../database/schema/index.js";
import type { BotDraft } from "./bot-draft.types.js";

export function toBotDraftDto(row: BotDraftRow): BotDraft {
  return {
    id: row.id,
    botId: row.botId,
    schemaVersion: row.schemaVersion,
    canvas: row.canvas,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
