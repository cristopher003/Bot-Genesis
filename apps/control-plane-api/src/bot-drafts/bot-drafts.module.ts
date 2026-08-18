import { Module } from "@nestjs/common";

import { BotVersionsModule } from "../bot-versions/bot-versions.module.js";
import { BotsModule } from "../bots/bots.module.js";
import { DatabaseModule } from "../database/database.module.js";
import { OrganizationSecretsModule } from "../organization-secrets/organization-secrets.module.js";
import { PluginsModule } from "../plugins/plugins.module.js";
import { BotDraftsController } from "./bot-drafts.controller.js";
import { BotDraftsRepository } from "./bot-drafts.repository.js";
import { BotDraftsService } from "./bot-drafts.service.js";

@Module({
  imports: [DatabaseModule, BotsModule, BotVersionsModule, OrganizationSecretsModule, PluginsModule],
  controllers: [BotDraftsController],
  providers: [BotDraftsRepository, BotDraftsService],
})
export class BotDraftsModule {}
