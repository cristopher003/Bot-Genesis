import type { OrganizationSecretRow } from "../database/schema/organization-secrets.js";

export interface OrganizationSecretListItem {
  id: string;
  name: string;
  updatedAt: string;
}

export function toOrganizationSecretListItem(row: OrganizationSecretRow): OrganizationSecretListItem {
  return {
    id: row.id,
    name: row.name,
    updatedAt: row.updatedAt.toISOString(),
  };
}
