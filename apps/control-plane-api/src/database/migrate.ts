import "reflect-metadata";

import { fileURLToPath } from "node:url";

import { Logger, Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { migrate } from "drizzle-orm/node-postgres/migrator";

import { DatabaseModule } from "./database.module.js";
import { DRIZZLE, type DrizzleClient } from "./drizzle.constants.js";

/**
 * Minimal composition root for the migration runner: ConfigModule (so
 * DATABASE_URL is read through ConfigService exactly as the app reads it,
 * including .env.local/.env resolution) + DatabaseModule. No controllers, no
 * guards, no HTTP listener.
 */
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, envFilePath: [".env.local", ".env"] }), DatabaseModule],
})
class MigrationModule {}

/**
 * Resolved from THIS module's own URL, not `process.cwd()`, so the same code
 * finds the SQL whether it runs as `src/database/migrate.ts` (dev/CI, cwd =
 * apps/control-plane-api) or as `dist/database/migrate.js` (Docker, cwd =
 * /repo). Both resolve `../../drizzle` to `<app root>/drizzle`.
 */
const migrationsFolder = fileURLToPath(new URL("../../drizzle", import.meta.url));

async function main(): Promise<void> {
  const logger = new Logger("db:migrate");
  const context = await NestFactory.createApplicationContext(MigrationModule, {
    logger: ["error", "warn", "log"],
  });
  try {
    const db = context.get<DrizzleClient>(DRIZZLE);
    logger.log(`applying migrations from ${migrationsFolder}`);
    await migrate(db, { migrationsFolder });
    logger.log("migrations applied");
  } finally {
    // Triggers DatabaseModule#onModuleDestroy -> pool.end(), so the process exits.
    await context.close();
  }
}

main().catch((error: unknown) => {
  new Logger("db:migrate").error(error);
  process.exitCode = 1;
});
