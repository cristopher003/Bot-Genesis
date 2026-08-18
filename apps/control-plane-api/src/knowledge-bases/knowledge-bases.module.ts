import { Module } from "@nestjs/common";

import { DatabaseModule } from "../database/database.module.js";
import { OrganizationSecretsModule } from "../organization-secrets/organization-secrets.module.js";
import { ProjectsModule } from "../projects/projects.module.js";
import { EmbeddingsService } from "./embeddings.service.js";
import { KnowledgeBasesController } from "./knowledge-bases.controller.js";
import { KnowledgeBasesRepository } from "./knowledge-bases.repository.js";
import { KnowledgeBasesService } from "./knowledge-bases.service.js";

@Module({
  imports: [DatabaseModule, ProjectsModule, OrganizationSecretsModule],
  controllers: [KnowledgeBasesController],
  providers: [KnowledgeBasesService, KnowledgeBasesRepository, EmbeddingsService],
  exports: [KnowledgeBasesService],
})
export class KnowledgeBasesModule {}
