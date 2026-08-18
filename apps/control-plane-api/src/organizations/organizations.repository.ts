import { Inject, Injectable } from "@nestjs/common";
import { eq } from "drizzle-orm";
import type { Organization } from "@bot-genesis/shared-types";

import { DRIZZLE, type DrizzleClient } from "../database/drizzle.constants.js";
import { organizations } from "../database/schema/index.js";
import { toOrganizationDto } from "./organization.mapper.js";

export interface UpdateOrganizationPatch {
  name?: string;
}

/**
 * There is no `:id` param anywhere in this module (see
 * OrganizationsController) — the single `organizationId` argument here IS
 * both "the scope" and "the resource id" at once, which is exactly why
 * `/organizations/me` is structurally incapable of cross-org access.
 */
@Injectable()
export class OrganizationsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleClient) {}

  async findOne(organizationId: string): Promise<Organization | null> {
    const [row] = await this.db
      .select()
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .limit(1);
    return row ? toOrganizationDto(row) : null;
  }

  async update(organizationId: string, patch: UpdateOrganizationPatch): Promise<Organization | null> {
    const [row] = await this.db
      .update(organizations)
      .set(patch)
      .where(eq(organizations.id, organizationId))
      .returning();
    return row ? toOrganizationDto(row) : null;
  }
}
