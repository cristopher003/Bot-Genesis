/**
 * Env provisioning for the UNIT tier only. `test/app.module.spec.ts` imports
 * the real AppModule, which now instantiates DatabaseModule
 * (getOrThrow("DATABASE_URL")), JwtModule.registerAsync
 * (getOrThrow("JWT_SECRET")), AND (as of Phase 9) RuntimeClientService
 * (getOrThrow("RUNTIME_API_URL")) — without these defaults that existing,
 * passing test would start failing at DI time.
 *
 * No connection is ever opened: pg.Pool is lazy, RuntimeClientService's
 * constructor only stores the URL string (no fetch happens at construction
 * time), and the unit tier never executes a query or a real HTTP call.
 * Writing process.env here is the env-provisioning layer, not application
 * code, so the "ConfigService, never process.env" rule is not in play.
 */
process.env.DATABASE_URL ??= "postgres://botgenesis:botgenesis@localhost:5432/botgenesis";
process.env.JWT_SECRET ??= "unit-test-secret-not-for-production";
process.env.JWT_EXPIRES_IN ??= "1h";
process.env.RUNTIME_API_URL ??= "http://localhost:8000";
process.env.SECRETS_MASTER_KEY ??=
  "0707070707070707070707070707070707070707070707070707070707070707";
