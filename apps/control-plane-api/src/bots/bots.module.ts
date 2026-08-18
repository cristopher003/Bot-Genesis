import { Module } from "@nestjs/common";

import { DatabaseModule } from "../database/database.module.js";
import { ProjectsModule } from "../projects/projects.module.js";
import { BotsController } from "./bots.controller.js";
import { BotsRepository } from "./bots.repository.js";
import { BotsService } from "./bots.service.js";

/**
 * Imports `ProjectsModule` for `ProjectsRepository` (parent-org
 * verification). Exports `BotsRepository` — `BotVersionsModule` imports
 * this module for the same reason, one level further down the hierarchy.
 */
@Module({
  imports: [DatabaseModule, ProjectsModule],
  controllers: [BotsController],
  providers: [BotsService, BotsRepository],
  exports: [BotsRepository],
})
export class BotsModule {}
