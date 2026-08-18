import { Body, Controller, Get, Patch } from "@nestjs/common";
import type { Organization } from "@bot-genesis/shared-types";

import type { AuthenticatedUser } from "../auth/auth.types.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import { UpdateOrganizationDto } from "./dto/update-organization.dto.js";
import { OrganizationsService } from "./organizations.service.js";

/**
 * `GET`/`PATCH /organizations/me` ONLY — no `:id` param, no list, no delete
 * handler. `@Controller("organizations")` with only a `me` sub-route means
 * `GET /organizations` (list-style) and `DELETE /organizations/me` both 404
 * with no code written to make that true (control-plane-crud: "Organization
 * has no list or delete route").
 */
@Controller("organizations")
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Get("me")
  getMe(@CurrentUser() user: AuthenticatedUser): Promise<Organization> {
    return this.organizationsService.getMine(user.organizationId);
  }

  @Patch("me")
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateOrganizationDto,
  ): Promise<Organization> {
    return this.organizationsService.updateMine(user.organizationId, dto);
  }
}
