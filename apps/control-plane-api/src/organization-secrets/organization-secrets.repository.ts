import { Inject, Injectable } from "@nestjs/common";
import { and, desc, eq } from "drizzle-orm";

import { DRIZZLE, type DrizzleClient } from "../database/drizzle.constants.js";
import { organizationSecrets } from "../database/schema/index.js";
import type { OrganizationSecretRow } from "../database/schema/organization-secrets.js";
import { toOrganizationSecretListItem, type OrganizationSecretListItem } from "./organization-secret.mapper.js";

@Injectable()
export class OrganizationSecretsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleClient) {}

  async listMeta(organizationId: string): Promise<OrganizationSecretListItem[]> {
    const rows = await this.db
      .select()
      .from(organizationSecrets)
      .where(eq(organizationSecrets.organizationId, organizationId))
      .orderBy(desc(organizationSecrets.updatedAt));
    return rows.map(toOrganizationSecretListItem);
  }

  async listCiphertextRows(organizationId: string): Promise<OrganizationSecretRow[]> {
    return this.db
      .select()
      .from(organizationSecrets)
      .where(eq(organizationSecrets.organizationId, organizationId));
  }

  async upsert(organizationId: string, name: string, ciphertext: string): Promise<OrganizationSecretListItem> {
    const [row] = await this.db
      .insert(organizationSecrets)
      .values({ organizationId, name, ciphertext })
      .onConflictDoUpdate({
        target: [organizationSecrets.organizationId, organizationSecrets.name],
        set: { ciphertext, updatedAt: new Date() },
      })
      .returning();
    if (!row) {
      throw new Error("Failed to upsert organization secret");
    }
    return toOrganizationSecretListItem(row);
  }

  async delete(organizationId: string, name: string): Promise<boolean> {
    const deleted = await this.db
      .delete(organizationSecrets)
      .where(and(eq(organizationSecrets.organizationId, organizationId), eq(organizationSecrets.name, name)))
      .returning({ id: organizationSecrets.id });
    return deleted.length > 0;
  }
}
