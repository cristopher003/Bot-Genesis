import type { Organization } from "@bot-genesis/shared-types";
import type { OrganizationRow } from "../database/schema/index.js";

/**
 * Pure function, no DI. Field-by-field, never spread — see project.mapper.ts
 * for the same discipline. Drops any column not in the wire contract and
 * converts Drizzle's `Date` to ISO-8601.
 */
export function toOrganizationDto(row: OrganizationRow): Organization {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
