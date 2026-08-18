import type { Canvas } from "@bot-genesis/flow-schema";

export interface BotDraft {
  id: string;
  botId: string;
  schemaVersion: string;
  canvas: Canvas;
  createdAt: string;
  updatedAt: string;
}
