import type { Project } from "@bot-genesis/shared-types";
import type { ProjectRow } from "../database/schema/index.js";

/**
 * Pure function, no DI. Field-by-field, NEVER spread — `{ ...row, createdAt:
 * … }` would silently forward any future column, which is exactly how a
 * leak reaches a response body.
 */
export function toProjectDto(row: ProjectRow): Project {
  return {
    id: row.id,
    organizationId: row.organizationId,
    name: row.name,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
