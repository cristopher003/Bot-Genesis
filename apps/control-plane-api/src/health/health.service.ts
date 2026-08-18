import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { SCHEMA_VERSION } from "@bot-genesis/flow-schema";
import { toPageResult, type PageResult } from "@bot-genesis/shared-types";

export interface HealthReport {
  status: "ok";
  service: string;
  schemaVersion: string;
  nodeEnv: string;
  /**
   * Placeholder pagination shape (real "recent runs"/"recent deploys"
   * listing is Épica 2 CRUD scope) — exercised here purely to prove
   * `@bot-genesis/shared-types`' hand-written `toPageResult` helper
   * resolves and works end-to-end through this app's workspace path dep,
   * not just `@bot-genesis/flow-schema`'s codegen'd side.
   */
  recentChecks: PageResult<string>;
}

/**
 * Real service (constructor injection, no `@Inject()` property injection)
 * backing `HealthController`. Reads `NODE_ENV` via the injected
 * `ConfigService` — never a raw `process.env` read — per project
 * standards.
 */
@Injectable()
export class HealthService {
  constructor(private readonly configService: ConfigService) {}

  check(): HealthReport {
    return {
      status: "ok",
      service: "@bot-genesis/control-plane-api",
      schemaVersion: SCHEMA_VERSION,
      nodeEnv: this.configService.get<string>("NODE_ENV", "development"),
      recentChecks: toPageResult(["ok"], { page: 1, pageSize: 1 }, 1),
    };
  }
}
