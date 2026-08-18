import { Inject, Injectable } from "@nestjs/common";
import { and, count, desc, eq } from "drizzle-orm";
import { toPageResult, type PageRequest, type PageResult, type Project } from "@bot-genesis/shared-types";

import { DRIZZLE, type DrizzleClient } from "../database/drizzle.constants.js";
import { projects } from "../database/schema/index.js";
import type { CreateProjectDto } from "./dto/create-project.dto.js";
import type { UpdateProjectDto } from "./dto/update-project.dto.js";
import { toProjectDto } from "./project.mapper.js";

/**
 * `organizationId` is the FIRST, REQUIRED parameter of every method here —
 * the tenant-isolation mechanism: an unscoped call is a compile error, not a
 * code-review miss. The scope predicate always lives INSIDE the same
 * select/update/delete statement, so there is no read-then-write TOCTOU gap.
 */
@Injectable()
export class ProjectsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleClient) {}

  async findMany(organizationId: string, page: PageRequest): Promise<PageResult<Project>> {
    const where = eq(projects.organizationId, organizationId);
    const [rows, [totals]] = await Promise.all([
      this.db
        .select()
        .from(projects)
        .where(where)
        .orderBy(desc(projects.createdAt))
        .limit(page.pageSize)
        .offset((page.page - 1) * page.pageSize),
      // count() -> `SQL<number>` (mapWith(Number)), so `.value` is a real
      // number — a raw `count(*)` would serialize bigint as a STRING and
      // silently break PageResult<T>'s contract.
      this.db.select({ value: count() }).from(projects).where(where),
    ]);
    return toPageResult(rows.map(toProjectDto), page, totals?.value ?? 0);
  }

  async findOne(organizationId: string, projectId: string): Promise<Project | null> {
    const [row] = await this.db
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.organizationId, organizationId)))
      .limit(1);
    return row ? toProjectDto(row) : null;
  }

  async create(organizationId: string, dto: CreateProjectDto): Promise<Project> {
    const [row] = await this.db
      .insert(projects)
      .values({ organizationId, name: dto.name, description: dto.description ?? null })
      .returning();
    if (!row) {
      throw new Error("Failed to create project");
    }
    return toProjectDto(row);
  }

  async update(organizationId: string, projectId: string, patch: UpdateProjectDto): Promise<Project | null> {
    // Scope predicate lives INSIDE the UPDATE — 0 rows returned => not
    // visible to this org => 404, decided by the service.
    const [row] = await this.db
      .update(projects)
      .set(patch)
      .where(and(eq(projects.id, projectId), eq(projects.organizationId, organizationId)))
      .returning();
    return row ? toProjectDto(row) : null;
  }

  async delete(organizationId: string, projectId: string): Promise<boolean> {
    const deleted = await this.db
      .delete(projects)
      .where(and(eq(projects.id, projectId), eq(projects.organizationId, organizationId)))
      .returning({ id: projects.id });
    return deleted.length > 0;
  }
}
