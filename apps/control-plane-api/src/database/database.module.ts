import { Inject, Module, type OnModuleDestroy } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { drizzle } from "drizzle-orm/node-postgres";
// ESM/CJS INTEROP: `pg`'s entry point does `module.exports = new PG(Client)`,
// which cjs-module-lexer cannot analyse — a named `import { Pool } from "pg"`
// fails at runtime with:
//   SyntaxError: Named export 'Pool' not found. The requested module 'pg' is a
//   CommonJS module, which may not support all module.exports as named exports.
// Default-import then destructure. (Same class of problem the flow-schema
// package solves with `createRequire` for ajv-formats.)
import pg from "pg";

import { DRIZZLE, PG_POOL, type DrizzleClient } from "./drizzle.constants.js";
import * as schema from "./schema/index.js";

const { Pool } = pg;

/**
 * NOT `@Global()`. Every feature module imports this module explicitly and
 * injects `@Inject(DRIZZLE)` — same reasoning as `ConfigService` over raw
 * `process.env`: the dependency is visible in the module graph instead of
 * ambient. `pg.Pool` connects LAZILY, so the app boots fine against a
 * database with no tables (required by specs/persistence-migrations
 * "Boot does not alter schema").
 */
@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: PG_POOL,
      inject: [ConfigService],
      useFactory: (configService: ConfigService): pg.Pool =>
        new Pool({
          // getOrThrow, not get: a control plane with no database is
          // misconfigured, and failing at boot beats failing on first request.
          connectionString: configService.getOrThrow<string>("DATABASE_URL"),
          max: configService.get<number>("DATABASE_POOL_MAX", 10),
        }),
    },
    {
      provide: DRIZZLE,
      inject: [PG_POOL],
      useFactory: (pool: pg.Pool): DrizzleClient => drizzle(pool, { schema }),
    },
  ],
  exports: [DRIZZLE],
})
export class DatabaseModule implements OnModuleDestroy {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  /** Drains the pool so `migrate.ts` and Jest exit instead of hanging. */
  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
