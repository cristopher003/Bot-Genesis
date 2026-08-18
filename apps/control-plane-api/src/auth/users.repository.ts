import { Inject, Injectable } from "@nestjs/common";
import { eq } from "drizzle-orm";

import { DRIZZLE, type DrizzleClient } from "../database/drizzle.constants.js";
import { organizations, users } from "../database/schema/index.js";

export interface CreateOrganizationWithOwnerInput {
  organizationName: string;
  email: string;
  passwordHash: string;
}

export interface CreateOrganizationWithOwnerResult {
  organization: { id: string };
  user: { id: string; organizationId: string };
}

/**
 * NOT exported from the module (`export` here is package-internal — only
 * `AuthService`, in the same directory, ever sees it). NEVER returned by a
 * controller.
 */
export interface UserCredentials {
  id: string;
  organizationId: string;
  passwordHash: string;
}

/**
 * The ONLY place `password_hash` is read in the codebase. Note
 * `findCredentialsByEmail` takes no `organizationId` — correctly, since it
 * *establishes* the org scope rather than operating within one. It is the
 * single documented exception to the "organizationId is the mandatory first
 * parameter" rule, and it lives here in the auth module where that is
 * auditable.
 */
@Injectable()
export class UsersRepository {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleClient) {}

  /**
   * One transaction: an org with no owner, or an owner with no org, are both
   * unreachable states. A duplicate `email` raises a real `23505` from this
   * transaction — the caller (`AuthService.register`) maps it to `409`.
   */
  async createOrganizationWithOwner(
    input: CreateOrganizationWithOwnerInput,
  ): Promise<CreateOrganizationWithOwnerResult> {
    return this.db.transaction(async (tx) => {
      const [organization] = await tx
        .insert(organizations)
        .values({ name: input.organizationName })
        .returning({ id: organizations.id });
      if (!organization) {
        throw new Error("Failed to create organization");
      }

      const [user] = await tx
        .insert(users)
        .values({
          organizationId: organization.id,
          email: input.email,
          passwordHash: input.passwordHash,
        })
        .returning({ id: users.id, organizationId: users.organizationId });
      if (!user) {
        throw new Error("Failed to create owner user");
      }

      return { organization, user };
    });
  }

  /**
   * Selects three explicit columns (not `select()`), so it cannot widen.
   * Grep `passwordHash` — it should appear here, in `schema/users.ts`, and in
   * `auth.service.ts`. Nowhere else.
   */
  async findCredentialsByEmail(email: string): Promise<UserCredentials | null> {
    const [row] = await this.db
      .select({ id: users.id, organizationId: users.organizationId, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    return row ?? null;
  }
}
