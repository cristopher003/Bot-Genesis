import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";

import { BotsModule } from "../bots/bots.module.js";
import { DatabaseModule } from "../database/database.module.js";
import { OrganizationSecretsModule } from "../organization-secrets/organization-secrets.module.js";
import { PluginsModule } from "../plugins/plugins.module.js";
import { BotVersionsController } from "./bot-versions.controller.js";
import { BotVersionsRepository } from "./bot-versions.repository.js";
import { BotVersionsService } from "./bot-versions.service.js";
import { RuntimeClientService } from "./runtime-client.service.js";

@Module({
  imports: [DatabaseModule, BotsModule, ConfigModule, OrganizationSecretsModule, PluginsModule],
  controllers: [BotVersionsController],
  providers: [BotVersionsService, BotVersionsRepository, RuntimeClientService],
  exports: [BotVersionsService, RuntimeClientService],
})
export class BotVersionsModule {}
