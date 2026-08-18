import { Inject, Injectable } from "@nestjs/common";
import { and, count, desc, eq, exists, sql } from "drizzle-orm";
import { toPageResult, type Bot, type PageRequest, type PageResult } from "@bot-genesis/shared-types";

import { DRIZZLE, type DrizzleClient } from "../database/drizzle.constants.js";
import { bots, projects } from "../database/schema/index.js";
import { toBotDto } from "./bot.mapper.js";
import type { CreateBotDto } from "./dto/create-bot.dto.js";
import type { UpdateBotDto } from "./dto/update-bot.dto.js";

/**
 * `bots` has NO `organization_id` column (see database/schema/bots.ts) — the
 * tenancy scope is derived through `projects.organization_id` via a
 * correlated `EXISTS` predicate inside the same statement. `EXISTS` (not
 * `innerJoin`) is required because it must also work inside `UPDATE`/
 * `DELETE`, where a join is not available.
 *
 * `create()` deliberately does NOT take `organizationId`: the parent
 * `projectId` is verified by `BotsService.create` (via
 * `ProjectsRepository.findOne(organizationId, dto.projectId)`) BEFORE this
 * method is ever called, so passing an unused `organizationId` here would
 * just be a speculative parameter with no call site (see Batch 2's
 * `AuthService` constructor precedent for why that is rejected).
 */
@Injectable()
export class BotsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleClient) {}

  private botInOrg(organizationId: string) {
    return exists(
      this.db
        .select({ one: sql`1` })
        .from(projects)
        .where(and(eq(projects.id, bots.projectId), eq(projects.organizationId, organizationId))),
    );
  }

  async findMany(organizationId: string, projectId: string, page: PageRequest): Promise<PageResult<Bot>> {
    const where = and(eq(bots.projectId, projectId), this.botInOrg(organizationId));
    const [rows, [totals]] = await Promise.all([
      this.db
        .select()
        .from(bots)
        .where(where)
        .orderBy(desc(bots.createdAt))
        .limit(page.pageSize)
        .offset((page.page - 1) * page.pageSize),
      this.db.select({ value: count() }).from(bots).where(where),
    ]);
    return toPageResult(rows.map(toBotDto), page, totals?.value ?? 0);
  }

  async findOne(organizationId: string, botId: string): Promise<Bot | null> {
    const [row] = await this.db
      .select()
      .from(bots)
      .where(and(eq(bots.id, botId), this.botInOrg(organizationId)))
      .limit(1);
    return row ? toBotDto(row) : null;
  }

  async create(projectId: string, dto: CreateBotDto): Promise<Bot> {
    const [row] = await this.db
      .insert(bots)
      .values({ projectId, name: dto.name, description: dto.description ?? null })
      .returning();
    if (!row) {
      throw new Error("Failed to create bot");
    }
    return toBotDto(row);
  }

  async update(organizationId: string, botId: string, patch: UpdateBotDto): Promise<Bot | null> {
    // EXISTS works inside UPDATE/DELETE where a JOIN would not — this is why
    // the predicate is a correlated subquery rather than innerJoin().
    const [row] = await this.db
      .update(bots)
      .set(patch)
      .where(and(eq(bots.id, botId), this.botInOrg(organizationId)))
      .returning();
    return row ? toBotDto(row) : null;
  }

  async delete(organizationId: string, botId: string): Promise<boolean> {
    const deleted = await this.db
      .delete(bots)
      .where(and(eq(bots.id, botId), this.botInOrg(organizationId)))
      .returning({ id: bots.id });
    return deleted.length > 0;
  }
}
