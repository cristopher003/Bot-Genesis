import type { Canvas, FlowIr } from "@bot-genesis/flow-schema";

/**
 * Wire DTO for an immutable BotVersion (list/get/create only — no
 * update/delete route exists anywhere in the API). `canvas`/`flowIr` are
 * typed by flow-schema's generated types; this is the one place
 * `@bot-genesis/shared-types` depends on another `packages/*` member
 * (type-only, acyclic — see design.md "shared-types gains a dependency on
 * flow-schema").
 */
export interface BotVersion {
  id: string;
  botId: string;
  version: string;
  schemaVersion: string;
  canvas: Canvas;
  flowIr: FlowIr;
  createdAt: string;
  updatedAt: string;
}
