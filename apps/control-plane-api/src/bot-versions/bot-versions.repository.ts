import { Inject, Injectable } from "@nestjs/common";
import { and, count, desc, eq, exists, sql } from "drizzle-orm";
import { toPageResult, type BotVersion, type PageRequest, type PageResult } from "@bot-genesis/shared-types";

import { DRIZZLE, type DrizzleClient } from "../database/drizzle.constants.js";
import { botVersions, bots, projects } from "../database/schema/index.js";
import { toBotVersionDto } from "./bot-version.mapper.js";

export interface CreateBotVersionInput {
  botId: string;
  version: string;
  schemaVersion: string;
  canvas: BotVersion["canvas"];
  flowIr: BotVersion["flowIr"];
}

/**
 * Two levels up the hierarchy (`bot_versions -> bots -> projects`), so the
 * tenancy predicate joins through both. There is deliberately NO update and
 * NO delete method here — BotVersion immutability (specs/domain-model) is
 * satisfied by absence, not a runtime check. `create()` (like
 * `BotsRepository.create`) does not take `organizationId`: the parent `botId`
 * is verified by `BotVersionsService` BEFORE this method runs.
 */
@Injectable()
export class BotVersionsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleClient) {}

  private botVersionInOrg(organizationId: string) {
    return exists(
      this.db
        .select({ one: sql`1` })
        .from(bots)
        .innerJoin(projects, eq(projects.id, bots.projectId))
        .where(and(eq(bots.id, botVersions.botId), eq(projects.organizationId, organizationId))),
    );
  }

  async findMany(organizationId: string, botId: string, page: PageRequest): Promise<PageResult<BotVersion>> {
    const where = and(eq(botVersions.botId, botId), this.botVersionInOrg(organizationId));
    const [rows, [totals]] = await Promise.all([
      this.db
        .select()
        .from(botVersions)
        .where(where)
        .orderBy(desc(botVersions.createdAt))
        .limit(page.pageSize)
        .offset((page.page - 1) * page.pageSize),
      this.db.select({ value: count() }).from(botVersions).where(where),
    ]);
    return toPageResult(rows.map(toBotVersionDto), page, totals?.value ?? 0);
  }

  async findOneByVersion(organizationId: string, botId: string, version: string): Promise<BotVersion | null> {
    const [row] = await this.db
      .select()
      .from(botVersions)
      .where(
        and(
          eq(botVersions.botId, botId),
          eq(botVersions.version, version),
          this.botVersionInOrg(organizationId),
        ),
      )
      .limit(1);
    return row ? toBotVersionDto(row) : null;
  }

  async create(input: CreateBotVersionInput): Promise<BotVersion> {
    const [row] = await this.db
      .insert(botVersions)
      .values({
        botId: input.botId,
        version: input.version,
        schemaVersion: input.schemaVersion,
        canvas: input.canvas,
        flowIr: input.flowIr,
      })
      .returning();
    if (!row) {
      throw new Error("Failed to create bot version");
    }
    return toBotVersionDto(row);
  }

  /**
   * Serialize version allocation per bot. Locking the parent row avoids the
   * racy MAX(version)+1 pattern while retaining immutable version rows.
   */
  async createNextPatch(
    input: Omit<CreateBotVersionInput, "version" | "flowIr"> & { compile: (version: string) => BotVersion["flowIr"] },
  ): Promise<BotVersion> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select id from bots where id = ${input.botId} for update`);
      const [latest] = await tx
        .select({ version: botVersions.version })
        .from(botVersions)
        .where(eq(botVersions.botId, input.botId))
        .orderBy(desc(botVersions.createdAt), desc(botVersions.version))
        .limit(1);
      const version = nextPatch(latest?.version);
      const [row] = await tx
        .insert(botVersions)
        .values({
          botId: input.botId,
          version,
          schemaVersion: input.schemaVersion,
          canvas: input.canvas,
          flowIr: input.compile(version),
        })
        .returning();
      if (!row) throw new Error("Failed to create bot version");
      return toBotVersionDto(row);
    });
  }
}

function nextPatch(version: string | undefined): string {
  if (!version) return "0.0.0";
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) throw new Error(`Cannot increment non-semver version "${version}"`);
  return `${match[1]}.${match[2]}.${Number(match[3]) + 1}`;
}
