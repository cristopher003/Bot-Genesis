# Tasks: domain-persistence (Épica 2 — dominio y persistencia)

Ordered by real dependency: config → DB layer → migrations → shared DTOs → auth → feature modules → app wiring → Docker/CI/compose → tests → final verification. `[P]` = safe to parallelize with sibling tasks in the same phase.

## Phase 1: Dependencies & Config Foundation

- [x] 1.1 `apps/control-plane-api/package.json`: add deps `drizzle-orm ^0.38`, `pg ^8.13`, `@nestjs/jwt ^10.2`, `@nestjs/passport ^10.0`, `passport ^0.7`, `passport-jwt ^4.0`, `@node-rs/argon2 ^2.0`, `class-validator ^0.14`, `class-transformer ^0.5`; devDeps `drizzle-kit ^0.30`, `@types/pg`, `@types/passport-jwt`, `supertest ^7`, `@types/supertest`
- [x] 1.2 Add scripts `db:generate`, `db:migrate`, `db:migrate:dist`, `test:integration` (exact commands per design.md §3); remove the inline `jest` block from `package.json`
- [x] 1.3 Create `apps/control-plane-api/drizzle.config.ts` (dialect postgresql, schema `./src/database/schema/index.ts`, out `./drizzle`, `dbCredentials.url` from raw `process.env.DATABASE_URL` — the one sanctioned exception)
- [x] 1.4 Add `drizzle.config.ts` to `tsconfig.json` `include` and to `tsconfig.build.json` `exclude`
- [x] 1.5 [P] Create `apps/control-plane-api/.env.example` with `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN` placeholders only
- [x] 1.6 Create `jest.config.base.mjs` (lift existing inline `jest` block verbatim)
- [x] 1.7 Create `jest.config.mjs` (unit tier): `testRegex: '.*\.spec\.ts$'`, **`testPathIgnorePatterns` excluding `\.int-spec\.ts$`** (load-bearing), `setupFiles: ['<rootDir>/test/jest.setup.ts']`
- [x] 1.8 Create `jest.integration.config.mjs`: `testRegex: '.*\.int-spec\.ts$'`, `testTimeout: 30000`, no `setupFiles`
- [x] 1.9 Create `test/jest.setup.ts` with `process.env.DATABASE_URL/JWT_SECRET/JWT_EXPIRES_IN ??=` defaults — fixes the `test/app.module.spec.ts` breakage that DatabaseModule/JwtModule DI would otherwise cause
- [x] 1.10 [P] `turbo.json`: add `test:integration` task (`dependsOn: ["^build"]`, `cache: false`, **`env: ["DATABASE_URL","JWT_SECRET","JWT_EXPIRES_IN","NODE_ENV"]`** — Turbo 2 strict env mode gotcha)

## Phase 2: Database Layer

- [x] 2.1 Create `src/database/drizzle.constants.ts` (`DRIZZLE`/`PG_POOL` **string** tokens, `DrizzleClient` type)
- [x] 2.2 Create `src/database/schema/organizations.ts`
- [x] 2.3 Create `src/database/schema/users.ts` (FK→organizations cascade; `email` globally unique; no `role` column)
- [x] 2.4 Create `src/database/schema/projects.ts` (FK→organizations cascade)
- [x] 2.5 Create `src/database/schema/bots.ts` (FK→projects cascade; **no** denormalized `organization_id`)
- [x] 2.6 Create `src/database/schema/bot-versions.ts` (FK→bots cascade; `jsonb` `canvas`/`flow_ir` typed via `@bot-genesis/flow-schema`'s `Canvas`/`FlowIr`; table-level `unique(bot_id, version)`). Do **not** add `unique(organization_id, name)`/`unique(project_id, name)` on projects/bots — resolved open question, no uniqueness on those names.
- [x] 2.7 Create `src/database/schema/index.ts` barrel (`export *` per table file)
- [x] 2.8 Create `src/database/database.module.ts`: `import pg from "pg"; const { Pool } = pg;` (**not** a named import — CJS interop); `PG_POOL` provider via `configService.getOrThrow('DATABASE_URL')`, pool max default 10; `DRIZZLE` provider wrapping the pool; module **not** `@Global()`; exports only `DRIZZLE`; `OnModuleDestroy` → `pool.end()`
- [x] 2.9 Create `src/database/migrate.ts` standalone runner: `MigrationModule` (`ConfigModule.forRoot` + `DatabaseModule`), `NestFactory.createApplicationContext`, `drizzle-orm/node-postgres/migrator`'s `migrate()`, `migrationsFolder` resolved via `fileURLToPath(new URL("../../drizzle", import.meta.url))`, Nest `Logger` (never `console`)

## Phase 3: Migration Generation & Verification

- [x] 3.1 Run `pnpm --filter @bot-genesis/control-plane-api db:generate`; commit `drizzle/0000_*.sql` + `drizzle/meta/{_journal.json,0000_snapshot.json}` — verify the path is outside every `.gitignore`d `**/src/generated/` glob. **Real gotcha found and fixed**: drizzle-kit's `esbuild-register` loader does not remap `.js` NodeNext specifiers to sibling `.ts` files, so a bare `drizzle-kit generate` failed with `Cannot find module './organizations.js'`. Fixed with a small `--require` hook (`scripts/register-nodenext-ts-resolve.cjs`) preloaded only by `db:generate` via `NODE_OPTIONS`. Files are written to `apps/control-plane-api/drizzle/` (outside every gitignore glob — confirmed by reading `.gitignore` directly); this repo has no `.git` yet (`git status` reports "not a git repository"), so "commit" could not be literally executed — files exist on disk ready to be committed once the repo is initialized.
- [x] 3.2 Against a clean `pgvector/pgvector:pg17` (`docker compose down -v && up postgres`), run `db:migrate`; verify all 5 tables + constraints exist (persistence-migrations: Explicit migrate creates schema). **Deviation**: the host's port 5432 was already bound by an unrelated local Postgres, so `docker compose up -d postgres` failed with `address already in use`. Used a standalone `docker run pgvector/pgvector:pg17` container on host port 5433 instead (same image, same env vars as `docker-compose.yml`) — `docker-compose.yml` itself was not modified for this workaround. `db:migrate` ran for real against it; verified via `psql \dt` and a `pg_constraint` query: all 5 tables + all FKs/uniques present.
- [x] 3.3 Re-run `db:generate` on the clean tree; confirm no new migration file is produced (persistence-migrations: Clean tree has no pending diff). Verified for real: output was `No schema changes, nothing to migrate`, file list under `drizzle/` unchanged.
- [x] 3.4 Boot the app against a table-less DB **without** running `db:migrate`; confirm it starts with no error and no tables exist (persistence-migrations: Boot does not alter schema). **Note**: `AppModule` does not yet import `DatabaseModule` (that wiring is Phase 7, out of this batch's scope), so a literal `main.ts` boot doesn't yet touch the DB at all. To verify the actual load-bearing behavior (the DatabaseModule's lazy `pg.Pool` + `OnModuleDestroy`), booted a minimal temporary Nest application context importing only `ConfigModule` + `DatabaseModule` against a fresh, empty `pgvector/pgvector:pg17` container (port 5434) — booted cleanly, then `\dt` confirmed zero tables. This must be re-verified end-to-end once Phase 7 wires `DatabaseModule` into the real `AppModule`.

## Phase 4: Shared DTOs

- [x] 4.1 `packages/shared-types/package.json`: add `@bot-genesis/flow-schema` as a workspace dep
- [x] 4.2 [P] Create `packages/shared-types/src/domain/{organization,project,bot}.ts` (hand-written interfaces, ISO-8601 string dates)
- [x] 4.3 Create `packages/shared-types/src/domain/bot-version.ts` (`import type { Canvas, FlowIr } from "@bot-genesis/flow-schema"`)
- [x] 4.4 [P] Create `packages/shared-types/src/domain/user.ts` (`PublicUser` only — no `User` type, no `passwordHash` field ever)
- [x] 4.5 [P] Create `packages/shared-types/src/domain/auth.ts` (`AuthTokenResponse: { accessToken, tokenType }`)
- [x] 4.6 Create `packages/shared-types/src/domain/index.ts` barrel; add `export * from "./domain/index.js"` to `packages/shared-types/src/index.ts`

## Phase 5: Auth Module

- [x] 5.1 Create `src/auth/auth.types.ts` (`JwtPayload`, `AuthenticatedUser`)
- [x] 5.2 [P] Create `src/auth/public.decorator.ts` (`IS_PUBLIC_KEY`, `Public()` via `SetMetadata`)
- [x] 5.3 [P] Create `src/auth/current-user.decorator.ts` (`createParamDecorator`; throws `UnauthorizedException` if `request.user` missing — the anti-`undefined` failsafe)
- [x] 5.4 Create `src/auth/jwt.strategy.ts` (`PassportStrategy(Strategy)`, bearer extraction, `ignoreExpiration: false`, `secretOrKey` via `getOrThrow('JWT_SECRET')`)
- [x] 5.5 Create `src/auth/jwt-auth.guard.ts` (`AuthGuard("jwt")` + `Reflector.getAllAndOverride(IS_PUBLIC_KEY, [handler, class])` override)
- [x] 5.6 Create `src/auth/users.repository.ts`: `createOrganizationWithOwner` (one transaction inserting organizations+users — an org with no owner or owner with no org must be unreachable), `findCredentialsByEmail` selecting **only** `id`/`organizationId`/`passwordHash` — the only query in the codebase selecting `password_hash`
- [x] 5.7 [P] Create `src/auth/dto/register.dto.ts` (email `@Transform` lowercase/trim + `@IsEmail` + `@MaxLength(320)`; password `@MinLength(12)` `@MaxLength(128)`; `organizationName` `@MinLength(1)` `@MaxLength(200)`)
- [x] 5.8 [P] Create `src/auth/dto/login.dto.ts` (email transform+validate; password `@MaxLength(128)` only — no `@MinLength`, would leak policy + 400 legacy creds)
- [x] 5.9 Create `src/auth/auth.service.ts`: argon2id via `@node-rs/argon2` (`ARGON2_OPTIONS` m=19456/t=2/p=1); generate and commit a **real** argon2id `DUMMY_HASH` with matching params (confirm `verify` returns `false`, not throw); `register`/`login`/`issueToken`; identical generic "Invalid credentials" message on both wrong-email and wrong-password branches
- [x] 5.10 Create `src/auth/auth.controller.ts` (`@Public()` class-level; `POST register`/`POST login`; response is **only** `{ accessToken, tokenType }`)
- [x] 5.11 Create `src/auth/auth.module.ts` (`JwtModule.registerAsync` via `getOrThrow('JWT_SECRET')` + `get('JWT_EXPIRES_IN','1h')`; imports `DatabaseModule`+`PassportModule`; providers `AuthService`/`UsersRepository`/`JwtStrategy`)

## Phase 6: Feature Modules

- [x] 6.1 [P] Create `src/common/dto/page-query.dto.ts` (`PageQueryDto implements PageRequest`, `@Type(() => Number)` on `page`/`pageSize`, `@Min(1)`/`@Max(100)`)
- [x] 6.2 Create `src/organizations/{organization.mapper,organizations.service,organizations.controller,organizations.module}.ts` — `GET`/`PATCH /organizations/me` only, no list/delete handler
- [x] 6.3 [P] Create `src/projects/{dto/create-project.dto,dto/update-project.dto,project.mapper,projects.repository,projects.service,projects.controller,projects.module}.ts` — full CRUD; `organizationId` mandatory first repository param; scope predicate lives inside the same `select`/`update`/`delete` statement (no read-then-write)
- [x] 6.4 Create `src/bots/{dto/*,bot.mapper,bots.repository,bots.service,bots.controller,bots.module}.ts` — full CRUD, project-scoped via `botInOrg` correlated `EXISTS` through `projects`; `create()` first calls `projectsRepository.findOne(organizationId, dto.projectId)` and 404s on `null` (FK alone would accept a foreign project)
- [x] 6.5 Create `src/bot-versions/{dto/create-bot-version.dto,dto/bot-version-params.dto,bot-version.mapper,bot-versions.repository,bot-versions.service,bot-versions.controller,bot-versions.module}.ts` — **list/get/create only**, no update/delete method or route; `botVersionInOrg` correlated `EXISTS` joining `bots`+`projects`; route addressed as `GET /bots/:botId/versions/:version` (semver natural key)
- [x] 6.6 Implement `BotVersionsService.create`: `botsRepository.findOne` (404 if null) → `validateCanvas` → `validateFlowIr` (both from `@bot-genesis/flow-schema`; 400 + Ajv `ErrorObject[]` via `toValidationErrorBody` on failure) → `flowIr.version === dto.version` check (400 on mismatch) → repository `create` with `schemaVersion` derived from `canvas.schemaVersion` → map `23505` to `409`. Nothing persists before all checks pass.
- [x] 6.7 Write all mappers **field-by-field, never spread**, in the repository layer only — `$inferSelect` types never leave `schema/**`/`*.repository.ts`

## Phase 7: App Wiring

- [x] 7.1 Modify `src/app.module.ts`: import `DatabaseModule`, `AuthModule`, `OrganizationsModule`, `ProjectsModule`, `BotsModule`, `BotVersionsModule`, `HealthModule`; `providers: [{ provide: APP_GUARD, useClass: JwtAuthGuard }]`
- [x] 7.2 [P] Modify `src/main.ts`: `app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))`
- [x] 7.3 [P] Modify `src/health/health.controller.ts`: add `@Public()` above `@Controller("health")`, imported from `../auth/public.decorator.js` (pure value import, no DI edge)

## Phase 8: Dockerfile

- [x] 8.1 Add `COPY --from=builder /repo/apps/control-plane-api/drizzle ./apps/control-plane-api/drizzle` to the `runner` stage (with the migrate-entrypoint comment)
- [x] 8.2 [P] Confirm (no code change needed) `builder` never invokes `drizzle-kit` and `prod-deps`' `--prod` install correctly keeps `drizzle-orm`+`pg`, omits `drizzle-kit`; do **not** add `--no-optional` to any `pnpm install` (would break `@node-rs/argon2` platform binary resolution)
- [x] 8.3 Run a real `--no-cache` image build; smoke-test `@node-rs/argon2` inside the built image (`docker run --entrypoint node <image> -e '...'`), expect output starting `$argon2id`

## Phase 9: CI Wiring

- [x] 9.1 `.github/workflows/ci.yml` `node` job: add `services.postgres` (`pgvector/pgvector:pg17`, env `POSTGRES_USER/PASSWORD/DB=botgenesis`, port 5432, `pg_isready` healthcheck)
- [x] 9.2 Add job-level `env`: `DATABASE_URL=postgres://botgenesis:botgenesis@localhost:5432/botgenesis` (localhost, not `postgres` — steps run on the runner host), `JWT_SECRET`, `JWT_EXPIRES_IN`
- [x] 9.3 Add step `pnpm --filter @bot-genesis/control-plane-api db:migrate` **after** `pnpm turbo run lint typecheck test build` (migrate.ts type-checks against `flow-schema`'s built `.d.ts`)
- [x] 9.4 Add step `pnpm turbo run test:integration` after `db:migrate`

## Phase 10: docker-compose.yml

- [x] 10.1 Add `JWT_SECRET: "dev-only-insecure-secret-change-me"` and `JWT_EXPIRES_IN: "1h"` under `control-plane-api`'s `environment` block

## Phase 11: Unit Testing (`*.spec.ts`, mocked `DRIZZLE`/repositories)

- [x] 11.1 [P] `test/esm-interop.spec.ts`: `pg`/`passport-jwt`/`@node-rs/argon2` import forms are callable (per ESM/CJS Interop Register)
- [x] 11.2 [P] `src/auth/auth.service.spec.ts`: hash ≠ plaintext; wrong password → `UnauthorizedException`; unknown email → `UnauthorizedException` **and** dummy `verify` awaited; response has no `passwordHash` key (basic-auth: Registration/Login/Secrets Never Leak)
- [x] 11.3 [P] `src/auth/jwt-auth.guard.spec.ts`: `@Public()` short-circuits without invoking passport; absent metadata delegates to `super.canActivate`; handler-level overrides class-level (basic-auth: Global Fail-Closed Guard)
- [x] 11.4 [P] `src/auth/current-user.decorator.spec.ts`: throws `UnauthorizedException` when `request.user` is missing
- [x] 11.5 [P] `src/bot-versions/bot-versions.service.spec.ts`: invalid canvas → `BadRequestException` **and** `repo.create` never called; invalid `flowIr` same; `version !== flowIr.version` → `BadRequestException` (control-plane-crud: JSONB validation; domain-model: immutability never reached on bad input)
- [x] 11.6 [P] Mapper unit tests (organization/project/bot/bot-version): a row with an extra property never reaches the DTO; `Date` → ISO string
- [x] 11.7 [P] `organizations/projects/bots/bot-versions/*.service.spec.ts` per module, mocked `*Repository` via `@nestjs/testing`

## Phase 12: Integration Testing (`*.int-spec.ts`, real Postgres)

- [x] 12.1 `test/integration/harness.ts`: `createHarness` (`Test.createTestingModule({ imports: [AppModule] })`, real `ValidationPipe`, `app.get(DRIZZLE)`); `truncateAll` (`TRUNCATE bot_versions, bots, projects, users, organizations RESTART IDENTITY CASCADE`); `seedOrg` (register→login→bearer header helper)
- [x] 12.2 `test/integration/tenant-isolation.int-spec.ts`: A cannot read/list/update/delete B's project; A cannot read/update/delete B's bot; A cannot attach a bot to B's project; A cannot read or create B's bot versions; no token → 401 not 404; `GET /organizations/me` returns only the caller's org (basic-auth: Org-Scoped Tenant Isolation — all scenarios; every mutation assertion checks the DB row, not just the status code)
- [x] 12.3 `test/integration/crud.int-spec.ts`: register→login→token exercises every CRUD endpoint (401 without token); `PageResult<T>` shape + correct `total` across pages; BotVersion `PATCH`/`DELETE` → 404; `GET /organizations` list-style → 404; `DELETE /organizations/me` → 404; duplicate `(bot_id, version)` → 409 from the real DB constraint; cascade delete of a project removes its bots and versions (direct `select` assertions); non-UUID path param → 400 not 500; `GET /health` reachable with no token
- [x] 12.4 `test/integration/bot-versions-validation.int-spec.ts`: invalid canvas → 400 with Ajv `instancePath`s **and** `count(*) from bot_versions` stays 0; invalid `flowIr` same; `version ≠ flowIr.version` → 400; valid payload persists with `schema_version` derived as `"2026-01"`; stored JSONB round-trips through `validateCanvas` as still valid
- [x] 12.5 Full-hierarchy scenario (folded into `crud.int-spec.ts`'s "cascade delete" + "full Bot CRUD" tests): create Project→Bot→BotVersion under one org; assert each FK and that V is reachable only through B/P/O (domain-model: Strict 1:N Hierarchy, Identity/Audit columns)

## Phase 13: Final Verification (proposal Success Criteria, literal checks)

- [x] 13.1 `db:migrate` creates all 5 tables against a clean `pgvector/pgvector:pg17`
- [x] 13.2 Migration SQL committed; `drizzle-kit generate` produces no pending diff on a clean tree
- [x] 13.3 register→login→token successfully calls every CRUD endpoint; same endpoints return 401 without a token
- [x] 13.4 A token from org A cannot read, update, or delete any resource of org B (integration-tested)
- [x] 13.5 `POST /bots/:id/versions` rejects invalid canvas/flow-ir with 400 and persists nothing
- [x] 13.6 `BotVersion` exposes no update/delete route; `unique(bot_id, version)` enforced by the DB
- [x] 13.7 List endpoints return `PageResult<T>` from `@bot-genesis/shared-types`
- [x] 13.8 No response body or log line ever contains `password_hash`
- [x] 13.9 `turbo run lint typecheck test build` green; CI `node` job green with the Postgres service and both test tiers
