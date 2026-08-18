import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Put } from "@nestjs/common";

import type { AuthenticatedUser } from "../auth/auth.types.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import { OrganizationSecretNameDto } from "./dto/organization-secret-name.dto.js";
import { UpsertOrganizationSecretDto } from "./dto/upsert-organization-secret.dto.js";
import type { OrganizationSecretListItem } from "./organization-secret.mapper.js";
import { OrganizationSecretsService } from "./organization-secrets.service.js";

@Controller("organizations/me/secrets")
export class OrganizationSecretsController {
  constructor(private readonly secretsService: OrganizationSecretsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser): Promise<OrganizationSecretListItem[]> {
    return this.secretsService.list(user.organizationId);
  }

  @Put(":name")
  upsert(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: OrganizationSecretNameDto,
    @Body() dto: UpsertOrganizationSecretDto,
  ): Promise<OrganizationSecretListItem> {
    return this.secretsService.upsert(user.organizationId, params.name, dto.value);
  }

  @Delete(":name")
  @HttpCode(HttpStatus.NO_CONTENT)
  delete(@CurrentUser() user: AuthenticatedUser, @Param() params: OrganizationSecretNameDto): Promise<void> {
    return this.secretsService.delete(user.organizationId, params.name);
  }
}
