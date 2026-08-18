import { Inject, Injectable } from "@nestjs/common";
import { and, eq, exists, sql } from "drizzle-orm";

import { DRIZZLE, type DrizzleClient } from "../database/drizzle.constants.js";
import { botDrafts, bots, projects } from "../database/schema/index.js";
import { toBotDraftDto } from "./bot-draft.mapper.js";
import type { BotDraft } from "./bot-draft.types.js";

@Injectable()
export class BotDraftsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleClient) {}

  private draftInOrg(organizationId: string) {
    return exists(
      this.db
        .select({ one: sql`1` })
        .from(bots)
        .innerJoin(projects, eq(projects.id, bots.projectId))
        .where(and(eq(bots.id, botDrafts.botId), eq(projects.organizationId, organizationId))),
    );
  }

  async findOne(organizationId: string, botId: string): Promise<BotDraft | null> {
    const [row] = await this.db
      .select()
      .from(botDrafts)
      .where(and(eq(botDrafts.botId, botId), this.draftInOrg(organizationId)))
      .limit(1);
    return row ? toBotDraftDto(row) : null;
  }

  async upsert(botId: string, canvas: BotDraft["canvas"]): Promise<BotDraft> {
    const [row] = await this.db
      .insert(botDrafts)
      .values({ botId, schemaVersion: canvas.schemaVersion, canvas })
      .onConflictDoUpdate({
        target: botDrafts.botId,
        set: { schemaVersion: canvas.schemaVersion, canvas, updatedAt: new Date() },
      })
      .returning();
    if (!row) throw new Error("Failed to upsert bot draft");
    return toBotDraftDto(row);
  }
}
