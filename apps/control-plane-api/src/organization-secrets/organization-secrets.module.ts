import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";

import { DatabaseModule } from "../database/database.module.js";
import { OrganizationSecretsController } from "./organization-secrets.controller.js";
import { OrganizationSecretsRepository } from "./organization-secrets.repository.js";
import { OrganizationSecretsService } from "./organization-secrets.service.js";

@Module({
  imports: [DatabaseModule, ConfigModule],
  controllers: [OrganizationSecretsController],
  providers: [OrganizationSecretsService, OrganizationSecretsRepository],
  exports: [OrganizationSecretsService],
})
export class OrganizationSecretsModule {}
