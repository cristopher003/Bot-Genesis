import { Controller, Get } from "@nestjs/common";

import { Public } from "../auth/public.decorator.js";
import { HealthService, type HealthReport } from "./health.service.js";

/**
 * `GET /health` — real endpoint (not a decorative stub), constructor
 * injection of `HealthService` (no `@Inject()` property injection), per
 * project standards.
 *
 * `@Public()`: a pure value (`SetMetadata`) import from `../auth/`, so this
 * creates no DI edge from `HealthModule` to `AuthModule` — the Docker
 * healthcheck must keep working with no bearer token, now that
 * `JwtAuthGuard` is registered globally (Phase 7, app.module.ts).
 */
@Public()
@Controller("health")
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  check(): HealthReport {
    return this.healthService.check();
  }
}
