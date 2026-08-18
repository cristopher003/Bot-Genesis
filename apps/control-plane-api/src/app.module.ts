import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";

import { AuthModule } from "./auth/auth.module.js";
import { JwtAuthGuard } from "./auth/jwt-auth.guard.js";
import { BotDraftsModule } from "./bot-drafts/bot-drafts.module.js";
import { BotVersionsModule } from "./bot-versions/bot-versions.module.js";
import { BotsModule } from "./bots/bots.module.js";
import { DatabaseModule } from "./database/database.module.js";
import { HealthModule } from "./health/health.module.js";
import { KnowledgeBasesModule } from "./knowledge-bases/knowledge-bases.module.js";
import { OrganizationSecretsModule } from "./organization-secrets/organization-secrets.module.js";
import { OrganizationsModule } from "./organizations/organizations.module.js";
import { PluginsModule } from "./plugins/plugins.module.js";
import { ProjectsModule } from "./projects/projects.module.js";

/**
 * Root module (ADR-0005: NestJS control plane). Kept intentionally thin —
 * per project standards, real feature modules live ≥2 directory levels
 * deep (see `./health/`), not crammed into this file.
 *
 * `JwtAuthGuard` is registered here as `APP_GUARD` — fail-closed by default,
 * mirroring the global `ValidationPipe` in `main.ts`: every route requires a
 * valid bearer token unless explicitly marked `@Public()`.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [".env.local", ".env"],
    }),
    DatabaseModule,
    AuthModule,
    OrganizationsModule,
    OrganizationSecretsModule,
    ProjectsModule,
    BotsModule,
    BotVersionsModule,
    BotDraftsModule,
    KnowledgeBasesModule,
    PluginsModule,
    HealthModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: JwtAuthGuard }],
})
export class AppModule {}
