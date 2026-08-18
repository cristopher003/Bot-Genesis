import { Module } from "@nestjs/common";

import { DatabaseModule } from "../database/database.module.js";
import { ProjectsController } from "./projects.controller.js";
import { ProjectsRepository } from "./projects.repository.js";
import { ProjectsService } from "./projects.service.js";

/**
 * Exports `ProjectsRepository` — `BotsModule` imports this module so
 * `BotsService.create` can verify a `projectId` belongs to the caller's org
 * before attaching a bot to it (see design.md "create scopes the parent").
 */
@Module({
  imports: [DatabaseModule],
  controllers: [ProjectsController],
  providers: [ProjectsService, ProjectsRepository],
  exports: [ProjectsRepository],
})
export class ProjectsModule {}
