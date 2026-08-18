import pg from "pg";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";

import { AppModule } from "../../src/app.module.js";

const { Pool } = pg;

/**
 * Regression test for persistence-migrations' "Boot does not alter schema"
 * scenario (flagged by sdd-verify: every prior confirmation of this behavior
 * — across all 5 apply batches and the verify pass itself — was a manual,
 * ad-hoc script, never a committed automated check). If a future change adds
 * an auto-migrate call to `main.ts`/`AppModule`/`DatabaseModule`, THIS test
 * is what catches the regression instead of a human re-discovering it.
 *
 * Runs against its own throwaway database (created and dropped here), not
 * the shared integration database every other `*.int-spec.ts` file uses —
 * asserting "no tables exist" against a DB that other suites have already
 * migrated and seeded would be meaningless.
 */
describe("Boot without migrate (persistence-migrations)", () => {
  const baseUrl = new URL(process.env.DATABASE_URL ?? "postgres://botgenesis:botgenesis@localhost:5432/botgenesis");
  const throwawayDbName = `boot_test_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  let maintenancePool: pg.Pool;
  let app: INestApplication | undefined;
  let originalDatabaseUrl: string | undefined;

  beforeAll(async () => {
    // Connects to the server's default maintenance database (whatever
    // database DATABASE_URL already targets) purely to issue `CREATE
    // DATABASE` — a throwaway sibling database on the same Postgres server.
    maintenancePool = new Pool({ connectionString: baseUrl.toString() });
    await maintenancePool.query(`CREATE DATABASE "${throwawayDbName}"`);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    await maintenancePool.query(`DROP DATABASE IF EXISTS "${throwawayDbName}"`);
    await maintenancePool.end();
  });

  it("boots the real AppModule against a table-less database with no error, and creates no tables", async () => {
    const throwawayUrl = new URL(baseUrl.toString());
    throwawayUrl.pathname = `/${throwawayDbName}`;

    originalDatabaseUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = throwawayUrl.toString();

    try {
      // Real AppModule — DatabaseModule + AuthModule + all 4 feature modules
      // + the global APP_GUARD — the exact module graph `main.ts` boots in
      // production, per this repo's "test the real thing" convention.
      const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
      app = moduleRef.createNestApplication();
      await app.init(); // Must not throw — DatabaseModule's pg.Pool only connects lazily.
    } finally {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }

    const throwawayPool = new Pool({ connectionString: throwawayUrl.toString() });
    try {
      const { rows } = await throwawayPool.query<{ table_name: string }>(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'",
      );
      expect(rows).toHaveLength(0);
    } finally {
      await throwawayPool.end();
    }
  });
});
