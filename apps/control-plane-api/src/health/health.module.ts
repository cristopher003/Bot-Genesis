import { Module } from "@nestjs/common";

import { HealthController } from "./health.controller.js";
import { HealthService } from "./health.service.js";

/**
 * Minimal real feature module (Phase 7 scaffold) — demonstrates the
 * constructor-injection pattern (controller depends on service depends on
 * ConfigService, all wired via Nest's DI container, no `@Inject()`
 * property injection) that every future Épica 2 domain module should
 * follow.
 */
@Module({
  controllers: [HealthController],
  providers: [HealthService],
})
export class HealthModule {}
