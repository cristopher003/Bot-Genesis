# Apply Progress: domain-persistence

## Batch 1 (Phase 1–3: Dependencies & Config Foundation, Database Layer, Migration Generation & Verification)

**Mode**: Standard (Strict TDD not active for this project)

### Completed Tasks

**Phase 1 — Dependencies & Config Foundation**
- [x] 1.1 `package.json` deps: `drizzle-orm ^0.38`, `pg ^8.13`, `@nestjs/jwt ^10.2`, `@nestjs/passport ^10.0`, `passport ^0.7`, `passport-jwt ^4.0`, `@node-rs/argon2 ^2.0`, `class-validator ^0.14`, `class-transformer ^0.5`; devDeps `drizzle-kit ^0.30`, `@types/pg`, `@types/passport-jwt`, `supertest ^7`, `@types/supertest`
- [x] 1.2 Scripts `db:generate`, `db:migrate`, `db:migrate:dist`, `test:integration` added; inline `jest` block removed from `package.json`
- [x] 1.3 `drizzle.config.ts` created (dialect postgresql, schema `./src/database/schema/index.ts`, out `./drizzle`)
- [x] 1.4 `drizzle.config.ts` added to `tsconfig.json` include + `tsconfig.build.json` exclude
- [x] 1.5 `.env.example` created (`DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN` placeholders only)
- [x] 1.6 `jest.config.base.mjs` created (shared config lifted from old inline block)
- [x] 1.7 `jest.config.mjs` (unit tier) created — `testPathIgnorePatterns` excludes `.int-spec.ts`
- [x] 1.8 `jest.integration.config.mjs` created — no `setupFiles`, `testTimeout: 30000`
- [x] 1.9 `test/jest.setup.ts` created with `??=` env defaults
- [x] 1.10 `turbo.json`: `test:integration` task added with explicit `env` array (Turbo 2 strict env mode)

**Phase 2 — Database Layer**
- [x] 2.1 `src/database/drizzle.constants.ts` (string tokens `DRIZZLE`/`PG_POOL`, `DrizzleClient` type)
- [x] 2.2 `src/database/schema/organizations.ts`
- [x] 2.3 `src/database/schema/users.ts` (FK→organizations cascade, `email` unique globally, no `role`)
- [x] 2.4 `src/database/schema/projects.ts` (FK→organizations cascade)
- [x] 2.5 `src/database/schema/bots.ts` (FK→projects cascade, no denormalized `organization_id`)
- [x] 2.6 `src/database/schema/bot-versions.ts` (FK→bots cascade, jsonb `canvas`/`flow_ir` typed via flow-schema, `unique(bot_id, version)`)
- [x] 2.7 `src/database/schema/index.ts` barrel
- [x] 2.8 `src/database/database.module.ts` — `import pg from "pg"; const { Pool } = pg;` CJS-interop fix used exactly as specified; not `@Global()`; exports only `DRIZZLE`; `OnModuleDestroy` drains the pool
- [x] 2.9 `src/database/migrate.ts` standalone runner (app context, no HTTP, Nest `Logger`)

**Phase 3 — Migration Generation & Verification**
- [x] 3.1 `db:generate` run for real; `drizzle/0000_cloudy_jocasta.sql` + `drizzle/meta/{_journal.json,0000_snapshot.json}` written to disk, outside every `.gitignore` glob. Could not literally `git commit` — **this repo has no `.git` yet** (confirmed: `git status` → "not a git repository"). Files exist on disk, ready to commit once the repo is initialized.
- [x] 3.2 `db:migrate` run for real against a live `pgvector/pgvector:pg17` container; all 5 tables + all FK/unique constraints verified via `psql`/`pg_constraint` query (see exact schema below)
- [x] 3.3 Re-ran `db:generate` on the clean tree: output `No schema changes, nothing to migrate` — confirmed no pending diff
- [x] 3.4 Booted a minimal Nest application context (ConfigModule + DatabaseModule only — `AppModule` doesn't wire `DatabaseModule` yet, that's Phase 7) against a fresh empty Postgres; booted with no error; confirmed zero tables afterward. **Must be re-verified end-to-end once Phase 7 wires `DatabaseModule` into the real `AppModule`.**

### Files Changed

| File | Action | What Was Done |
|------|--------|----------------|
| `apps/control-plane-api/package.json` | Modified | +deps/devDeps, +4 scripts, removed inline `jest` block |
| `apps/control-plane-api/drizzle.config.ts` | Created | drizzle-kit CLI config |
| `apps/control-plane-api/tsconfig.json` | Modified | `include` +`drizzle.config.ts` |
| `apps/control-plane-api/tsconfig.build.json` | Modified | `exclude` +`drizzle.config.ts` |
| `apps/control-plane-api/.env.example` | Created | placeholder env vars |
| `apps/control-plane-api/jest.config.base.mjs` | Created | shared jest/ESM config |
| `apps/control-plane-api/jest.config.mjs` | Created | unit tier |
| `apps/control-plane-api/jest.integration.config.mjs` | Created | integration tier |
| `apps/control-plane-api/test/jest.setup.ts` | Created | unit-tier env defaults |
| `turbo.json` | Modified | +`test:integration` task |
| `apps/control-plane-api/src/database/drizzle.constants.ts` | Created | DRIZZLE/PG_POOL tokens |
| `apps/control-plane-api/src/database/schema/organizations.ts` | Created | table |
| `apps/control-plane-api/src/database/schema/users.ts` | Created | table |
| `apps/control-plane-api/src/database/schema/projects.ts` | Created | table |
| `apps/control-plane-api/src/database/schema/bots.ts` | Created | table |
| `apps/control-plane-api/src/database/schema/bot-versions.ts` | Created | table |
| `apps/control-plane-api/src/database/schema/index.ts` | Created | barrel |
| `apps/control-plane-api/src/database/database.module.ts` | Created | DRIZZLE provider + pg.Pool factory |
| `apps/control-plane-api/src/database/migrate.ts` | Created | standalone migration runner |
| `apps/control-plane-api/drizzle/0000_cloudy_jocasta.sql` | Created (generated) | migration SQL |
| `apps/control-plane-api/drizzle/meta/_journal.json` | Created (generated) | drizzle-kit metadata |
| `apps/control-plane-api/drizzle/meta/0000_snapshot.json` | Created (generated) | drizzle-kit metadata |
| `apps/control-plane-api/scripts/register-nodenext-ts-resolve.cjs` | Created (NEW, not in design.md) | `--require` hook fixing a real drizzle-kit/NodeNext `.js`→`.ts` resolution gap — see Deviations |

### Deviations from Design

1. **New file not in design.md**: `apps/control-plane-api/scripts/register-nodenext-ts-resolve.cjs`, preloaded only by the `db:generate` script via `NODE_OPTIONS="--require ..."`. **Why**: `drizzle-kit generate` loads TS schema files through `esbuild-register`, a CommonJS `require()` hook. `esbuild-register` teaches `Module._extensions` how to *compile* `.ts`, but never teaches `Module._resolveFilename` to treat an explicit `./foo.js` specifier as "try `./foo.ts` if the literal `.js` doesn't exist" — the NodeNext extension-mapping convention this repo's schema files use for every cross-file import (`users.ts` imports `./organizations.js`, `bots.ts` imports `./projects.js`, etc., because those same files are compiled by `tsc`/NodeNext for the running app). Without the hook, `db:generate` failed immediately with `Error: Cannot find module './organizations.js'`. This is a genuine gap in drizzle-kit 0.30.x's loader, not a design flaw — the design's schema code is exactly as specified in design.md, unchanged. The hook only rewrites `.js`→`.ts` when the literal `.js` file is absent and a sibling `.ts` exists; it has zero effect on the compiled app (`dist/` always has real `.js`) and zero effect on Jest (ts-jest's own `moduleNameMapper` already solves this independently for tests).
2. **Verification environment workaround (no code/design change)**: this sandbox's host already has a local Postgres bound to `127.0.0.1:5432`, so `docker compose up -d postgres` failed with `address already in use`. Verified against standalone `docker run pgvector/pgvector:pg17` containers on alternate host ports (5433/5434) instead — same image, same credentials as `docker-compose.yml`. `docker-compose.yml` was **not** modified as part of this workaround.
3. **Task 3.4 scope note**: `AppModule` does not import `DatabaseModule` yet (Phase 7, next batch), so a literal `node dist/main.js` boot doesn't touch Postgres at all yet. Verified the actual load-bearing behavior — `DatabaseModule`'s lazy `pg.Pool` connection + clean boot — via a temporary standalone Nest application context (ConfigModule + DatabaseModule only), deleted after verification. Flagging for Phase 7/13 re-verification once the real `AppModule` wiring lands.

### Issues Found

None beyond the drizzle-kit resolution gotcha above (resolved, documented, and covered by a code comment in the hook file itself).

### Exact Resulting Schema (for later batches — feature modules, mappers, DTOs)

Generated by drizzle-kit from the TS schema and confirmed live against Postgres (`\dt` + `pg_constraint`):

```sql
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);

CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "bots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "bot_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bot_id" uuid NOT NULL,
	"version" varchar(32) NOT NULL,
	"schema_version" varchar(16) NOT NULL,
	"canvas" jsonb NOT NULL,
	"flow_ir" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bot_versions_bot_id_version_unique" UNIQUE("bot_id","version")
);

ALTER TABLE "users" ADD CONSTRAINT "users_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "projects" ADD CONSTRAINT "projects_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "bots" ADD CONSTRAINT "bots_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "bot_versions" ADD CONSTRAINT "bot_versions_bot_id_bots_id_fk" FOREIGN KEY ("bot_id") REFERENCES "public"."bots"("id") ON DELETE cascade ON UPDATE no action;
```

Column/type reference for repository/mapper code in later batches (camelCase TS property → snake_case DB column):

- `organizations`: `id` (uuid), `name` (text), `createdAt`/`created_at` (timestamptz), `updatedAt`/`updated_at` (timestamptz)
- `users`: `id`, `organizationId`/`organization_id` (uuid, FK cascade), `email` (text, globally unique), `passwordHash`/`password_hash` (text — NEVER select outside `users.repository.ts`), `createdAt`, `updatedAt`
- `projects`: `id`, `organizationId`/`organization_id` (uuid, FK cascade), `name` (text), `description` (text, nullable), `createdAt`, `updatedAt`
- `bots`: `id`, `projectId`/`project_id` (uuid, FK cascade) — **no** `organization_id` column, `name` (text), `description` (text, nullable), `createdAt`, `updatedAt`
- `bot_versions`: `id`, `botId`/`bot_id` (uuid, FK cascade), `version` (varchar(32)), `schemaVersion`/`schema_version` (varchar(16)), `canvas` (jsonb, typed `Canvas`), `flowIr`/`flow_ir` (jsonb, typed `FlowIr`), `createdAt`, `updatedAt`. Unique constraint `bot_versions_bot_id_version_unique` on `(bot_id, version)`. No update/delete path anywhere (immutability by absence).

`schema/index.ts` barrel export names (import from `../database/schema/index.js`): `organizations`, `OrganizationRow`, `NewOrganizationRow`, `users`, `UserRow`, `NewUserRow`, `projects`, `ProjectRow`, `NewProjectRow`, `bots`, `BotRow`, `NewBotRow`, `botVersions`, `BotVersionRow`, `NewBotVersionRow`.

`DRIZZLE` injection token (string `"DRIZZLE"`) exported from `src/database/drizzle.constants.ts`, type `DrizzleClient = NodePgDatabase<typeof schema>`. `PG_POOL` exists but is intentionally NOT exported from `DatabaseModule`.

### Verification Commands Run (all real, no fallback)

```bash
pnpm install
cd apps/control-plane-api
pnpm run db:generate                     # → 5 tables, 1 migration file written
docker run --rm -d -e POSTGRES_USER=botgenesis -e POSTGRES_PASSWORD=botgenesis \
  -e POSTGRES_DB=botgenesis -p 5433:5432 pgvector/pgvector:pg17
DATABASE_URL="postgres://botgenesis:botgenesis@localhost:5433/botgenesis" pnpm run db:migrate
# psql \dt + pg_constraint query → all 5 tables + all FKs/uniques confirmed
pnpm run db:generate                     # → "No schema changes, nothing to migrate"
# temporary app-context boot against a SEPARATE clean container (port 5434) → boots OK, \dt empty after
npx tsc -p tsconfig.build.json --noEmit  # clean
npx tsc -p tsconfig.json --noEmit        # clean
NODE_OPTIONS=--experimental-vm-modules npx jest --config jest.config.mjs  # 3/3 passing (existing suite unaffected)
npx eslint . --max-warnings 0            # clean
```

### Remaining Tasks

- [ ] Phase 4: Shared DTOs (`packages/shared-types/src/domain/**`)
- [ ] Phase 5: Auth Module
- [ ] Phase 6: Feature Modules
- [ ] Phase 7: App Wiring (imports `DatabaseModule` into `AppModule` — re-verify task 3.4 end-to-end here)
- [ ] Phase 8: Dockerfile
- [ ] Phase 9: CI Wiring
- [ ] Phase 10: docker-compose.yml
- [ ] Phase 11: Unit Testing
- [ ] Phase 12: Integration Testing
- [ ] Phase 13: Final Verification

### Status

23/23 tasks in Phase 1–3 complete (1.1–1.10, 2.1–2.9, 3.1–3.4). Ready for the next apply batch (Phase 4 onward).

## Orchestrator Verification (post-batch, independent re-run)

Same discipline as the prior change: re-verified independently rather than trusting the sub-agent's self-report.

- `pnpm install` — clean. `npx tsc --noEmit` on `control-plane-api` — clean. `npx turbo run lint test build --filter=@bot-genesis/control-plane-api --force` — **7/7 green**, existing 3 Jest tests still pass (confirms `test/jest.setup.ts` genuinely fixes the `AppModule` DI break before `DatabaseModule` is even wired in — `ConfigService.getOrThrow` defaults kick in).
- Real migration test against a **freshly-created, isolated** `pgvector/pgvector:pg17` container (not reusing any prior state): `pnpm run db:migrate` → real Nest `MigrationModule` boot + `[db:migrate] migrations applied` log. `\dt` confirmed all 5 tables exist; `\d bot_versions` confirmed the `unique(bot_id, version)` constraint and the `ON DELETE CASCADE` FK are real, not just present in the SQL file.
- Re-ran `db:generate` against the (still-clean, uncommitted-diff) tree — real drizzle-kit output: `"No schema changes, nothing to migrate 😴"`, zero new files. Reproducible determinism confirmed, not a one-off.
- Verification container torn down (`docker rm -f`) after confirming — no leftover state.
- Spot-checked `database.module.ts`'s `import pg from "pg"; const { Pool } = pg;` fix is exactly as the design specified (not the broken named-import form).

All claims in this batch's own report hold up. Proceeding straight to Batch 2 (Phase 4–5) per the user's "todo de largo" instruction — no pause for check-in unless a genuine blocker surfaces.

## Batch 2 (Phase 4–5: Shared DTOs, Auth Module)

**Mode**: Standard (Strict TDD not active for this project)

### Completed Tasks

**Phase 4 — Shared DTOs**
- [x] 4.1 `packages/shared-types/package.json`: added `"@bot-genesis/flow-schema": "workspace:*"` to `dependencies`
- [x] 4.2 `packages/shared-types/src/domain/{organization,project,bot}.ts` created (hand-written interfaces, ISO-8601 string dates, exactly per design.md §6)
- [x] 4.3 `packages/shared-types/src/domain/bot-version.ts` created (`import type { Canvas, FlowIr } from "@bot-genesis/flow-schema"`)
- [x] 4.4 `packages/shared-types/src/domain/user.ts` created — `PublicUser` only (`id`, `organizationId`, `email`, `createdAt`); no `User` type exists anywhere
- [x] 4.5 `packages/shared-types/src/domain/auth.ts` created — `AuthTokenResponse: { accessToken: string; tokenType: "Bearer" }`
- [x] 4.6 `packages/shared-types/src/domain/index.ts` barrel created; `packages/shared-types/src/index.ts` gained `export * from "./domain/index.js";`

**Phase 5 — Auth Module**
- [x] 5.1 `src/auth/auth.types.ts` — `JwtPayload` (`sub`, `organizationId`, `iat?`, `exp?`), `AuthenticatedUser` (`userId`, `organizationId`)
- [x] 5.2 `src/auth/public.decorator.ts` — `IS_PUBLIC_KEY = "auth:isPublic"`, `Public()` via `SetMetadata`
- [x] 5.3 `src/auth/current-user.decorator.ts` — `createParamDecorator`; throws `UnauthorizedException` if `request.user` is missing
- [x] 5.4 `src/auth/jwt.strategy.ts` — `PassportStrategy(Strategy)`, `ExtractJwt.fromAuthHeaderAsBearerToken()`, `ignoreExpiration: false`, `secretOrKey` via `getOrThrow('JWT_SECRET')`
- [x] 5.5 `src/auth/jwt-auth.guard.ts` — `AuthGuard("jwt")` + `Reflector.getAllAndOverride(IS_PUBLIC_KEY, [handler, class])` override
- [x] 5.6 `src/auth/users.repository.ts` — `createOrganizationWithOwner` (real `db.transaction`, inserts `organizations` then `users` in one transaction — an org with no owner or an owner with no org cannot exist); `findCredentialsByEmail` selects **only** `id`/`organizationId`/`passwordHash` (explicit column list, not `select()`) — the only query in the codebase that reads `password_hash`
- [x] 5.7 `src/auth/dto/register.dto.ts` — email `@Transform` lowercase/trim + `@IsEmail` + `@MaxLength(320)`; password `@MinLength(12)` `@MaxLength(128)`; `organizationName` `@MinLength(1)` `@MaxLength(200)`
- [x] 5.8 `src/auth/dto/login.dto.ts` — email transform+validate; password `@MaxLength(128)` only, no `@MinLength`
- [x] 5.9 `src/auth/auth.service.ts` — argon2id via `@node-rs/argon2` (`ARGON2_OPTIONS`: m=19456, t=2, p=1); **genuinely generated and verified** `DUMMY_HASH` (see dedicated section below); `register`/`login`/`issueToken`; identical `"Invalid credentials"` message on both the unknown-email and wrong-password branches; register wraps the transaction in try/catch and maps a real `23505` to `ConflictException` (409) via a new small helper, `src/common/db-errors.ts#isUniqueViolation`
- [x] 5.10 `src/auth/auth.controller.ts` — `@Public()` class-level; `POST /auth/register` (default 201), `POST /auth/login` (`@HttpCode(200)`); both return only `AuthTokenResponse` (`{ accessToken, tokenType }`) — no user object anywhere in the response
- [x] 5.11 `src/auth/auth.module.ts` — `JwtModule.registerAsync` via `getOrThrow('JWT_SECRET')` + `get('JWT_EXPIRES_IN', '1h')`; imports `DatabaseModule` + `PassportModule` directly (not `@Global()`); `providers: [AuthService, UsersRepository, JwtStrategy]`

### Files Changed

| File | Action | What Was Done |
|------|--------|----------------|
| `packages/shared-types/package.json` | Modified | +`@bot-genesis/flow-schema` workspace dependency |
| `packages/shared-types/src/domain/organization.ts` | Created | `Organization` interface |
| `packages/shared-types/src/domain/project.ts` | Created | `Project` interface |
| `packages/shared-types/src/domain/bot.ts` | Created | `Bot` interface |
| `packages/shared-types/src/domain/bot-version.ts` | Created | `BotVersion` interface (`canvas: Canvas`, `flowIr: FlowIr`) |
| `packages/shared-types/src/domain/user.ts` | Created | `PublicUser` interface (no credential field) |
| `packages/shared-types/src/domain/auth.ts` | Created | `AuthTokenResponse` interface |
| `packages/shared-types/src/domain/index.ts` | Created | barrel re-exporting the 6 files above |
| `packages/shared-types/src/index.ts` | Modified | +`export * from "./domain/index.js";` |
| `apps/control-plane-api/src/auth/auth.types.ts` | Created | `JwtPayload`, `AuthenticatedUser` |
| `apps/control-plane-api/src/auth/public.decorator.ts` | Created | `@Public()` + `IS_PUBLIC_KEY` |
| `apps/control-plane-api/src/auth/current-user.decorator.ts` | Created | `@CurrentUser()` param decorator |
| `apps/control-plane-api/src/auth/jwt.strategy.ts` | Created | passport-jwt strategy |
| `apps/control-plane-api/src/auth/jwt-auth.guard.ts` | Created | reflector-aware `AuthGuard("jwt")` |
| `apps/control-plane-api/src/auth/users.repository.ts` | Created | `createOrganizationWithOwner` (transaction), `findCredentialsByEmail` |
| `apps/control-plane-api/src/auth/dto/register.dto.ts` | Created | `class-validator` DTO |
| `apps/control-plane-api/src/auth/dto/login.dto.ts` | Created | `class-validator` DTO |
| `apps/control-plane-api/src/auth/auth.service.ts` | Created | register/login/issueToken, `DUMMY_HASH` constant |
| `apps/control-plane-api/src/auth/auth.controller.ts` | Created | `POST /auth/register`, `POST /auth/login` |
| `apps/control-plane-api/src/auth/auth.module.ts` | Created | `JwtModule.registerAsync` composition |
| `apps/control-plane-api/src/common/db-errors.ts` | Created (NEW, not explicitly in a task line) | `isUniqueViolation(error)` helper — see Deviations #2 |

### Deviations from Design

1. **`Algorithm` const-enum / `isolatedModules` conflict (real compile error found and fixed)**: design.md's `AuthService` snippet does `import { Algorithm, hash, verify } from "@node-rs/argon2"` and then `algorithm: Algorithm.Argon2id`. `@node-rs/argon2`'s `Algorithm` is declared `export declare const enum Algorithm { Argon2d=0, Argon2i=1, Argon2id=2 }` in its `.d.ts`. This app's real `tsconfig.json` has `isolatedModules: true` (required for ts-jest's per-file ESM transpilation), and under `isolatedModules`, VALUE access to an ambient const enum member is `TS2748: Cannot access ambient const enums when 'isolatedModules' is enabled` — a genuine compile error, reproduced and confirmed via `npx tsc -p tsconfig.json --noEmit`. **Fix**: `import { hash, verify, type Algorithm } from "@node-rs/argon2"` (type-only import for `Algorithm`), then a local `const ARGON2ID_ALGORITHM: Algorithm = 2;` with a comment pinning the numeric value against the `.d.ts` (`Argon2id = 2`), used in place of the enum-member expression. Zero behavior change — same numeric value, just referenced in a way `isolatedModules` allows. `npx tsc -p tsconfig.json --noEmit` and `-p tsconfig.build.json --noEmit` are both clean after the fix.
2. **`src/common/db-errors.ts` — new file, not itself a numbered task line**: design.md's `AuthService.register` comment says "Unique-email violation (23505) -> 409 Conflict" but the shown code has no visible `try/catch` around `createOrganizationWithOwner`. Design's layering rule ("Service... maps DB errors -> HTTP exceptions") and the identical pattern already specified for `BotVersionsService.create` (`isUniqueViolation(error)` — an as-yet-unwritten helper referenced by name in design.md line 1024) both point at one shared helper. Implemented it now, in `src/common/` (used only by `auth.service.ts` in this batch; `bot-versions.service.ts` in Phase 6 will reuse the identical helper rather than reinventing it). `register()` now wraps the transaction call in try/catch and throws `ConflictException` on a real `23505`.
3. **`AuthService` constructor — dropped the unused `organizationsRepository` parameter**: design.md's `AuthService` snippet declares `constructor(private readonly usersRepository: UsersRepository, private readonly organizationsRepository: OrganizationsRepository, private readonly jwtService: JwtService)`, but neither `register()` nor `login()` nor `issueToken()` in the same snippet ever reference `organizationsRepository` — it is dead code in every shown method. `OrganizationsRepository` also does not exist yet (it is Phase 6 scope: `src/organizations/`), so wiring it in now would either (a) force a premature, unused Phase 6 file into this batch, or (b) leave an unresolvable DI dependency. Implemented `AuthService` with exactly `(usersRepository, jwtService)`. Flagging this for `sdd-verify`: if Phase 6/13 discovers a real use for `organizationsRepository` inside `AuthService`, add it back then with an actual call site — do not carry an unused constructor parameter forward speculatively.
4. **Register HTTP status**: design.md doesn't state the status codes explicitly for the two routes. Used Nest's default `201 Created` for `POST /auth/register` (a resource — an Organization + User — is genuinely created) and explicit `@HttpCode(200)` for `POST /auth/login` (no resource created, matches spec's "the response includes a valid JWT access token" with no stated creation semantics). Flagging for `sdd-verify` in case `crud.int-spec.ts` (Phase 12) asserts a specific status.
5. **App wiring intentionally NOT touched**: per the batch's explicit scope boundary and `tasks.md`'s Phase 7 (7.1–7.3), `src/app.module.ts` still does not import `AuthModule`/`DatabaseModule`, and `src/health/health.controller.ts` still has no `@Public()`. `AuthModule` is fully self-contained and imports `DatabaseModule` itself (as the batch instructions explicitly anticipated), so it type-checks, lints, and builds standalone, but it is not yet reachable from a running `AppModule` — that reachability, and the `@Public()` health controller, are Phase 7's job next batch.

### Issues Found

None beyond the `isolatedModules`/const-enum gotcha above (found, fixed, and documented in the code itself).

### The `DUMMY_HASH` Constant — Genuinely Generated and Verified (not faked)

Confirmed via a real `node -e` script run inside `apps/control-plane-api` (so `@node-rs/argon2` resolves to the actual installed native binding, not a hypothetical):

```js
const { hash, verify, Algorithm } = require('@node-rs/argon2');
const opts = { algorithm: Algorithm.Argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 }; // == ARGON2_OPTIONS
const dummy = await hash('this-value-is-never-a-real-users-password-dummy-hash-for-anti-enumeration', opts);
// dummy === "$argon2id$v=19$m=19456,t=2,p=1$3anNblhSOJ4FBisxVSH7dQ$+RdCLzeZX3zpu9utLb2VGIksVyXpGju/no8XshcXSjM"
await verify(dummy, 'anything-else-entirely');                                    // -> false (NOT thrown)
await verify(dummy, 'this-value-is-never-a-real-users-password-dummy-hash-for-anti-enumeration'); // -> true
```

That exact string (re-extracted from the committed `auth.service.ts` and re-run through `verify()` a second time, independently, after the file was written) reproduces `false` on mismatch and `true` on match, with no exception thrown either way. This is the load-bearing property design.md and tasks.md both flagged as an open risk: a malformed PHC string would make `verify()` throw on the anti-enumeration path, turning a `401` into a `500` and (worse) making the timing/exception behavior distinguish "unknown email" from "wrong password" — the exact leak the dummy-hash mechanism exists to close. Verified NOT to happen.

### Exact Wire-DTO Interfaces Now Available in `@bot-genesis/shared-types` (for Phase 6 feature modules)

All hand-written, TS-only, re-exported from `packages/shared-types/src/index.ts` (import as `import type { X } from "@bot-genesis/shared-types"`):

```ts
export interface Organization {
  id: string; name: string; createdAt: string; updatedAt: string;
}
export interface Project {
  id: string; organizationId: string; name: string; description: string | null;
  createdAt: string; updatedAt: string;
}
export interface Bot {
  id: string; projectId: string; name: string; description: string | null;
  createdAt: string; updatedAt: string;
}
export interface BotVersion {
  id: string; botId: string; version: string; schemaVersion: string;
  canvas: Canvas; flowIr: FlowIr; // from @bot-genesis/flow-schema
  createdAt: string; updatedAt: string;
}
export interface PublicUser {
  id: string; organizationId: string; email: string; createdAt: string;
  // NO passwordHash — and there is no `User` type at all, only `PublicUser`.
}
export interface AuthTokenResponse {
  accessToken: string; tokenType: "Bearer";
}
```

All date fields are ISO-8601 `string` (never `Date`) — Phase 6 mappers must call `.toISOString()` when converting a Drizzle row (`Date`-typed columns) to these DTOs, exactly as design.md's `toProjectDto` example shows. Field-by-field mapping only, never spread.

### Verification Commands Run (all real, no fallback)

```bash
pnpm install                                                    # links @bot-genesis/flow-schema into shared-types' node_modules
pnpm --filter @bot-genesis/shared-types build                   # tsc clean, dist/domain/**/*.{js,d.ts} produced
cd apps/control-plane-api
npx tsc -p tsconfig.json --noEmit                                # clean (after the isolatedModules/const-enum fix)
npx tsc -p tsconfig.build.json --noEmit                          # clean
npx eslint . --max-warnings 0                                    # clean
NODE_OPTIONS=--experimental-vm-modules npx jest --config jest.config.mjs   # 3/3 passing (existing suite, AppModule untouched)
node -e "... verify(DUMMY_HASH, wrong) -> false; verify(DUMMY_HASH, correct) -> true"  # DUMMY_HASH re-verified against the literal string in the committed file
cd /home/cgsolis-cal-r2/Documentos/proyectos/personal/Bot-Genesis
npx turbo run lint typecheck test build --filter=@bot-genesis/control-plane-api --filter=@bot-genesis/shared-types --force
# 9/9 tasks successful (both packages' lint/test/build; shared-types codegen ran too)
```

### Remaining Tasks

- [ ] Phase 6: Feature Modules
- [ ] Phase 7: App Wiring (imports `DatabaseModule` + `AuthModule` into `AppModule`; `@Public()` on `HealthController`; re-verify task 3.4 end-to-end here)
- [ ] Phase 8: Dockerfile
- [ ] Phase 9: CI Wiring
- [ ] Phase 10: docker-compose.yml
- [ ] Phase 11: Unit Testing (includes `auth.service.spec.ts`, `jwt-auth.guard.spec.ts`, `current-user.decorator.spec.ts` — deliberately NOT written this batch, per the batch's own instruction not to duplicate Phase 11's explicit scope)
- [ ] Phase 12: Integration Testing
- [ ] Phase 13: Final Verification

### Status

39/39 tasks in Phase 1–5 complete (1.1–1.10, 2.1–2.9, 3.1–3.4, 4.1–4.6, 5.1–5.11). Ready for the next apply batch (Phase 6 onward).

## Orchestrator Verification (post-batch, independent re-run)

- Confirmed no `password_hash`/credential field leaks into any `packages/shared-types/src/domain/*` interface — only comments explaining why it's deliberately absent.
- Independently re-ran the `DUMMY_HASH` verification (not just trusted the report): `verify(DUMMY_HASH, "wrong-password-xyz")` via a real `node -e` script using the actual installed `@node-rs/argon2` → **`false`, no throw**. The constant is a genuine, working argon2id hash, not a placeholder string.
- Confirmed the `Algorithm` const-enum TS2748 fix is real: `import { hash, verify, type Algorithm } from "@node-rs/argon2"` + `const ARGON2ID_ALGORITHM: Algorithm = 2` — a real, documented workaround, not a silent `any`-cast.
- `pnpm install` clean. `npx turbo run lint test build --filter=@bot-genesis/control-plane-api --filter=@bot-genesis/shared-types --force` → **9/9 green**, existing 3 Jest tests + 10 shared-types Vitest tests all still pass.
- Confirmed `app.module.ts` and `health.controller.ts` were NOT touched this batch (Phase 7's scope, correctly deferred).

All claims held up. Proceeding straight to Batch 3 (Phase 6–7: feature modules + app wiring) per "todo de largo."

## Batch 3 (Phase 6–7: Feature Modules, App Wiring)

**Mode**: Standard (Strict TDD not active for this project)

### Completed Tasks

**Phase 6 — Feature Modules**
- [x] 6.1 `src/common/dto/page-query.dto.ts` — `PageQueryDto implements PageRequest`, `@Type(() => Number)` on `page`/`pageSize`, `@Min(1)`/`@Max(100)`, defaults `page=1`/`pageSize=DEFAULT_PAGE_SIZE`
- [x] 6.2 `src/organizations/{organization.mapper,organizations.repository,organizations.service,organizations.controller,organizations.module,dto/update-organization.dto}.ts` — `GET`/`PATCH /organizations/me` only; no `:id`, no list, no delete handler. **`organizations.repository.ts` was added beyond tasks.md's literal file list** — see Deviations #1.
- [x] 6.3 `src/projects/{dto/create-project.dto,dto/update-project.dto,dto/project-params.dto,project.mapper,projects.repository,projects.service,projects.controller,projects.module}.ts` — full CRUD; `organizationId` mandatory first repository param on every method including `create` (it is genuinely used there — inserted as the FK column value); scope predicate lives inside the same `select`/`update`/`delete` statement (no read-then-write TOCTOU gap)
- [x] 6.4 `src/bots/{dto/create-bot.dto,dto/update-bot.dto,dto/bot-params.dto,dto/list-bots-query.dto,bot.mapper,bots.repository,bots.service,bots.controller,bots.module}.ts` — full CRUD, project-scoped via `botInOrg` correlated `EXISTS` through `projects`; `create()` and `findMany()` both call `projectsRepository.findOne(organizationId, projectId)` first and 404 on `null` (the FK alone would accept a foreign project, and a foreign project's bot list must look like a nonexistent project's, not an empty one)
- [x] 6.5 `src/bot-versions/{dto/create-bot-version.dto,dto/bot-id-params.dto,dto/bot-version-params.dto,bot-version.mapper,bot-versions.repository,bot-versions.service,bot-versions.controller,bot-versions.module}.ts` — **list/get/create only**, no update/delete method AND no update/delete route (confirmed empty in the real route table — see Verification below); `botVersionInOrg` correlated `EXISTS` joining `bots`+`projects`; `GET /bots/:botId/versions/:version` addressed by semver natural key
- [x] 6.6 `BotVersionsService.create`: `botsRepository.findOne` (404 if null) → `validateCanvas` → `validateFlowIr` (both from `@bot-genesis/flow-schema`; 400 + real Ajv `ErrorObject[]`-shaped `details` via `toValidationErrorBody` on failure) → `flowIr.version === dto.version` check (400 on mismatch) → repository `create` with `schemaVersion` derived from `canvas.schemaVersion` → `23505` mapped to `409` via the existing `isUniqueViolation` helper from `src/common/db-errors.ts` (Batch 2). Verified live: nothing persists before all checks pass (see curl transcript).
- [x] 6.7 All mappers (`organization.mapper.ts`, `project.mapper.ts`, `bot.mapper.ts`, `bot-version.mapper.ts`) written field-by-field, never spread; `$inferSelect` row types (`OrganizationRow`/`ProjectRow`/`BotRow`/`BotVersionRow`) never leave `schema/**` or `*.repository.ts` — every controller/service signature uses only `@bot-genesis/shared-types` DTOs

**Phase 7 — App Wiring**
- [x] 7.1 `src/app.module.ts`: imports `DatabaseModule`, `AuthModule`, `OrganizationsModule`, `ProjectsModule`, `BotsModule`, `BotVersionsModule`, `HealthModule`; `providers: [{ provide: APP_GUARD, useClass: JwtAuthGuard }]` — exactly matching design.md's snippet
- [x] 7.2 `src/main.ts`: `app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))` added right after `NestFactory.create`
- [x] 7.3 `src/health/health.controller.ts`: `@Public()` added above `@Controller("health")`, imported from `../auth/public.decorator.js` — confirmed a pure value (`SetMetadata`) import, no DI edge from `HealthModule` to `AuthModule` (the existing `HealthModule`'s `providers`/`imports` were untouched)

### Files Changed

| File | Action | What Was Done |
|------|--------|----------------|
| `apps/control-plane-api/src/common/dto/page-query.dto.ts` | Created | Validated `PageRequest` for `@Query()` bindings |
| `apps/control-plane-api/src/organizations/organization.mapper.ts` | Created | Row→DTO mapper |
| `apps/control-plane-api/src/organizations/organizations.repository.ts` | Created (beyond tasks.md's literal 6.2 file list — see Deviations #1) | `findOne`/`update` by `organizationId` (dual role: scope AND resource id) |
| `apps/control-plane-api/src/organizations/organizations.service.ts` | Created | `getMine`/`updateMine`, 404 mapping |
| `apps/control-plane-api/src/organizations/organizations.controller.ts` | Created | `GET`/`PATCH /organizations/me` |
| `apps/control-plane-api/src/organizations/organizations.module.ts` | Created | Wires the four files above |
| `apps/control-plane-api/src/organizations/dto/update-organization.dto.ts` | Created (beyond tasks.md's literal file list — see Deviations #2) | `class-validator` PATCH payload |
| `apps/control-plane-api/src/projects/dto/create-project.dto.ts` | Created | `class-validator` create payload, `implements Pick<Project,"name">` |
| `apps/control-plane-api/src/projects/dto/update-project.dto.ts` | Created | `class-validator` patch payload |
| `apps/control-plane-api/src/projects/dto/project-params.dto.ts` | Created (beyond tasks.md's literal file list — see Deviations #3) | `@IsUUID() projectId` path-param DTO |
| `apps/control-plane-api/src/projects/project.mapper.ts` | Created | Row→DTO mapper (matches design.md verbatim) |
| `apps/control-plane-api/src/projects/projects.repository.ts` | Created | `findMany`/`findOne`/`create`/`update`/`delete`, `organizationId` first param throughout |
| `apps/control-plane-api/src/projects/projects.service.ts` | Created | 404 mapping over the repository |
| `apps/control-plane-api/src/projects/projects.controller.ts` | Created | Full CRUD routes, `@Delete` returns `204` |
| `apps/control-plane-api/src/projects/projects.module.ts` | Created | Exports `ProjectsRepository` for `BotsModule` |
| `apps/control-plane-api/src/bots/dto/create-bot.dto.ts` | Created | Body carries `projectId` (`@IsUUID`) |
| `apps/control-plane-api/src/bots/dto/update-bot.dto.ts` | Created | Patch payload |
| `apps/control-plane-api/src/bots/dto/bot-params.dto.ts` | Created | `@IsUUID() botId` path-param DTO |
| `apps/control-plane-api/src/bots/dto/list-bots-query.dto.ts` | Created | `projectId` (required `@IsUUID`) + pagination |
| `apps/control-plane-api/src/bots/bot.mapper.ts` | Created | Row→DTO mapper |
| `apps/control-plane-api/src/bots/bots.repository.ts` | Created | `botInOrg` correlated `EXISTS`; `create(projectId, dto)` — no `organizationId` param (see Deviations #4) |
| `apps/control-plane-api/src/bots/bots.service.ts` | Created | Parent-project verification before create/list; 404 mapping |
| `apps/control-plane-api/src/bots/bots.controller.ts` | Created | Full CRUD routes, `@Delete` returns `204` |
| `apps/control-plane-api/src/bots/bots.module.ts` | Created | Imports `ProjectsModule`, exports `BotsRepository` |
| `apps/control-plane-api/src/bot-versions/dto/create-bot-version.dto.ts` | Created | `version`/`canvas`/`flowIr`, `@IsObject()` only (Ajv owns deep validation) |
| `apps/control-plane-api/src/bot-versions/dto/bot-id-params.dto.ts` | Created | `@IsUUID() botId` for list/create routes |
| `apps/control-plane-api/src/bot-versions/dto/bot-version-params.dto.ts` | Created | `botId` (UUID) + `version` (semver) for the `get` route |
| `apps/control-plane-api/src/bot-versions/bot-version.mapper.ts` | Created | Row→DTO mapper |
| `apps/control-plane-api/src/bot-versions/bot-versions.repository.ts` | Created | `botVersionInOrg` two-level `EXISTS` join; NO update/delete method; `create()` takes no `organizationId` (see Deviations #4) |
| `apps/control-plane-api/src/bot-versions/bot-versions.service.ts` | Created | flow-schema gating pipeline; `toValidationErrorBody` typed via `ValidationResult<unknown>` (see Deviations #5) |
| `apps/control-plane-api/src/bot-versions/bot-versions.controller.ts` | Created | `GET`/`POST /bots/:botId/versions`, `GET /bots/:botId/versions/:version` — no other routes |
| `apps/control-plane-api/src/bot-versions/bot-versions.module.ts` | Created | Imports `BotsModule` |
| `apps/control-plane-api/src/app.module.ts` | Modified | +6 imports, +`APP_GUARD` |
| `apps/control-plane-api/src/main.ts` | Modified | +global `ValidationPipe` |
| `apps/control-plane-api/src/health/health.controller.ts` | Modified | +`@Public()` |

### Deviations from Design

1. **`src/organizations/organizations.repository.ts` — created, though tasks.md's 6.2 bullet lists only `{organization.mapper,organizations.service,organizations.controller,organizations.module}.ts`**: design.md's own Component Map (line 111: `organizations/ # NEW — controller/service/repository/mapper`) and its "Layering (identical in all four modules)" section both require a `Controller → Service → Repository` chain for every one of the four feature modules, no exception carved out for organizations. Batch 2 already anticipated this file's existence (`AuthService` deviation #3: "`OrganizationsRepository` also does not exist yet — it is Phase 6 scope: `src/organizations/`"). tasks.md's bullet is read as an abbreviated file list, not a literal exhaustive one (compare: 6.3/6.4/6.5's bullets DO list every file including the repository for the other three modules — omitting it only for 6.2 looks like an oversight, not an intentional simplification). Implemented `OrganizationsRepository` to keep the architecture consistent across all four modules, as design.md's own component map requires.
2. **`src/organizations/dto/update-organization.dto.ts` — new file, not named in any task bullet**: `PATCH /organizations/me` needs a validated request body; design.md's route table specifies the route but never shows the DTO (unlike Project/Bot/BotVersion, whose DTOs design.md spells out explicitly). Following the same `class-validator` pattern as every other module's DTOs (`@IsOptional @IsString @MinLength(1) @MaxLength(200) name?`).
3. **`src/projects/dto/project-params.dto.ts` and `src/bots/dto/bot-params.dto.ts` — new files, not named in tasks.md**: design.md explicitly shows this exact pattern for `BotVersionParamsDto` ("LOAD-BEARING: without this, a non-UUID sends... `22P02`... 500. control-plane-crud requires 400") but only wrote the one instance for BotVersion. The same 500-vs-400 gap exists identically for `/projects/:projectId` and `/bots/:botId` — verified live in this batch's smoke test (`GET /projects/not-a-uuid` → `400 {"message":["projectId must be a UUID"]}`, not a Postgres `22P02`/500). Added the equivalent params DTOs for Project and Bot to close the same gap consistently, per control-plane-crud's "400 for validation failures" requirement.
4. **`BotsRepository.create(projectId, dto)` and `BotVersionsRepository.create(input)` do NOT take `organizationId` as their first parameter, despite design.md's ADR-worthy "organizationId is the mandatory first parameter of every repository method" decision and its own `BotVersionsService.create` snippet showing `this.botVersionsRepository.create(user.organizationId, {...})`.** Reason: `bots` and `bot_versions` have no `organization_id` column at all (by design — see schema/bots.ts and schema/bot-versions.ts), so `organizationId` cannot participate in the insert's `VALUES` and there is no `WHERE` clause on an insert to scope. Parent-org verification already happened one line earlier in the SERVICE (`projectsRepository.findOne`/`botsRepository.findOne`, both of which DO take `organizationId` first and are the actual enforcement point). Passing an unused `organizationId` parameter into `create()` anyway would trip this repo's real, zero-tolerance lint gate: `@typescript-eslint/no-unused-vars` is `"warn"` in `eslint.config.js`, and `eslint . --max-warnings 0` (this app's `lint` script) turns any warning into a failure. Verified concretely: `npx eslint . --max-warnings 0` is clean with this signature; it would NOT be clean with an unused `organizationId` param. This mirrors Batch 2's own precedent exactly (`AuthService` constructor deviation #3: "do not carry an unused constructor parameter forward speculatively"). The tenant-isolation guarantee is unaffected — it is enforced by the service-layer parent check before `create()` is ever called, and this was independently verified live (see Verification below: org B attaching a bot to org A's project, or creating a version under org A's bot, both 404 before any insert is attempted).
5. **`toValidationErrorBody`'s `errors` parameter is typed via `ValidationResult<unknown>` (re-exported by `@bot-genesis/flow-schema`) instead of importing `ErrorObject` from `"ajv"` directly, as design.md's literal snippet does** (`function toValidationErrorBody(field, errors: ErrorObject[] | null)`). `ajv` is NOT a declared dependency of `@bot-genesis/control-plane-api`'s `package.json` — only `@bot-genesis/flow-schema` depends on it directly (confirmed by reading `packages/flow-schema/package.json`). Under pnpm's default strict `node_modules` isolation (no `.npmrc` override in this repo — confirmed empty), importing `"ajv"` directly from `control-plane-api` would be a phantom dependency: it would happen to resolve today (because `flow-schema` hoists it), but is not a declared, sanctioned dependency edge. Changed the helper to accept the whole `ValidationResult<unknown>` object and read `.errors` off it — TypeScript still gets full structural typing for `instancePath`/`schemaPath`/`keyword`/`message`/`params` with zero new dependency, declared or phantom. `npx tsc --noEmit` confirms `e.instancePath` etc. resolve correctly with no `any`.
6. **`DELETE` endpoints on `Project` and `Bot` return `204 No Content`** (`@HttpCode(HttpStatus.NO_CONTENT)`), not Nest's default `200`. design.md does not specify a delete status code anywhere (only register's `201`/login's explicit `200` are discussed, both in Batch 2). `204` is the standard REST convention for a successful delete with no body, and the proposal/specs never assert a specific status for delete beyond "the operation succeeds" (control-plane-crud's "Full CRUD on Project and Bot" scenario only asserts the operation succeeds, not a numeric code). Verified live: `DELETE /bots/:botId` → `204`, then `GET` on the same id → `404`. Flagging for `sdd-verify` in case Phase 12's `crud.int-spec.ts` asserts a different code.
7. **`BotsService.findMany` verifies the parent `projectId` belongs to the caller's org (404 if not) rather than silently returning an empty `PageResult`** for a `projectId` that exists but belongs to another org. design.md's own snippet only shows this check for `create()` ("`create` scopes the parent..."); the batch's instructions used the word "other operations" without enumerating `findMany` explicitly. Chose 404-for-list because `bots` list is *always* scoped by an explicit `projectId` query param (unlike `Project`'s own top-level list, which has no parent to check) — a `projectId` from another org should look exactly like a nonexistent project, consistent with `create()`'s and `findOne()`'s behavior for the same parent. Verified live: org B listing bots under org A's project → `404 {"message":"Project not found"}`, not `200 {"items":[],"total":0}`.

### Issues Found

None. All lint/typecheck/build/test gates are clean, and the live smoke test (below) exercised every route with no unexpected failures.

### Exact REST Endpoint List (all 4 feature modules, confirmed live via Nest's own `RouterExplorer` log at real app boot — see Verification)

| Method | Path | Module | Notes |
|---|---|---|---|
| `GET` | `/organizations/me` | Organizations | 404 if (theoretically) org missing; in practice unreachable |
| `PATCH` | `/organizations/me` | Organizations | body: `{ name? }` |
| `GET` | `/projects` | Projects | `PageQueryDto` (`page`,`pageSize`) |
| `POST` | `/projects` | Projects | body: `{ name, description? }` → `201` |
| `GET` | `/projects/:projectId` | Projects | `:projectId` validated `@IsUUID` |
| `PATCH` | `/projects/:projectId` | Projects | body: `{ name?, description? }` |
| `DELETE` | `/projects/:projectId` | Projects | → `204` |
| `GET` | `/bots` | Bots | query: `projectId` (required, `@IsUUID`) + pagination |
| `POST` | `/bots` | Bots | body: `{ projectId, name, description? }` → `201` |
| `GET` | `/bots/:botId` | Bots | `:botId` validated `@IsUUID` |
| `PATCH` | `/bots/:botId` | Bots | body: `{ name?, description? }` |
| `DELETE` | `/bots/:botId` | Bots | → `204` |
| `GET` | `/bots/:botId/versions` | BotVersions | pagination only |
| `POST` | `/bots/:botId/versions` | BotVersions | body: `{ version, canvas, flowIr }` → `201` |
| `GET` | `/bots/:botId/versions/:version` | BotVersions | `:version` semver natural key |

**Confirmed absent** (no route registered at all — verified against the real `RouterExplorer` boot log, not just "not implemented"): `GET /organizations` (list), `DELETE /organizations/me`, `PATCH /bots/:botId/versions/:version`, `DELETE /bots/:botId/versions/:version`.

### Real, Hands-On Verification (Phase 6–7 working together end-to-end)

Per the batch's explicit instruction, this went beyond unit-level correctness — a real booted app against a real Postgres, exercised via real `curl` requests, not mocked.

**Environment**: host port 5432 was occupied by an unrelated container (`pruebas-doc-db-1`); used a fresh, isolated `docker run pgvector/pgvector:pg17` on port **5435** instead (`docker-compose.yml` untouched).

```bash
docker run --rm -d --name domain-persistence-smoke -e POSTGRES_USER=botgenesis \
  -e POSTGRES_PASSWORD=botgenesis -e POSTGRES_DB=botgenesis -p 5435:5432 pgvector/pgvector:pg17
DATABASE_URL="postgres://botgenesis:botgenesis@localhost:5435/botgenesis" \
JWT_SECRET="smoke-test-secret-not-for-production" JWT_EXPIRES_IN="1h" \
pnpm run db:migrate
# -> [db:migrate] applying migrations ... [db:migrate] migrations applied

npx tsc -p tsconfig.build.json   # real build, dist/main.js produced
DATABASE_URL="postgres://botgenesis:botgenesis@localhost:5435/botgenesis" \
JWT_SECRET="smoke-test-secret-not-for-production" JWT_EXPIRES_IN="1h" PORT=3901 \
node dist/main.js &
# -> full AppModule boot log confirms every module initializes in order:
#    PassportModule, ConfigModule, AppModule, JwtModule, DatabaseModule,
#    HealthModule, AuthModule, OrganizationsModule, ProjectsModule, BotsModule,
#    BotVersionsModule — and RouterExplorer prints EXACTLY the 15-route table
#    above, with NO PATCH/DELETE on bot-versions and NO list/delete on
#    organizations (task 3.4's Phase 7 re-verification: DatabaseModule is now
#    wired into the REAL AppModule, and it still boots clean against a
#    migrated DB with a lazy pg.Pool — no connection error at boot).
```

Curl transcript (abridged to the load-bearing lines; full output captured live during this batch):

```
GET  /health                (no token)          -> 200
GET  /projects               (no token)          -> 401
POST /auth/register  {email, password, organizationName: "Smoke Org"}
  -> 200 {"accessToken":"...", "tokenType":"Bearer"}
POST /auth/login     {email, password}
  -> 200 {"accessToken":"...", "tokenType":"Bearer"}
GET  /organizations/me       (org A token) -> 200 {"id":"...","name":"Smoke Org",...}
POST /projects        {"name":"Smoke Project"}  (org A) -> 201 {id, organizationId, name, description:null, createdAt, updatedAt}
GET  /projects                                  (org A) -> 200 {"items":[{...}],"page":1,"pageSize":20,"total":1}   <- real PageResult<Project>
POST /bots  {"projectId":"<A's project>","name":"Smoke Bot"}  (org A) -> 201 {id, projectId, name, description:null, ...}
GET  /bots?projectId=<A's project>              (org A) -> 200 PageResult<Bot>, total:1
POST /bots/<botId>/versions {"version":"1.0.0","canvas":{"bogus":true},"flowIr":{"bogus":true}}  (org A)
  -> 400 {"message":"Invalid canvas","field":"canvas","details":[ ...real Ajv ErrorObject[]: "must have required property 'schemaVersion'", "'canvasId'", "'nodes'", "'edges'", "must NOT have additional properties" ...]}
POST /bots/<botId>/versions {"version":"1.0.0", canvas: <valid, from flow-schema's own test fixture>, flowIr: <valid>}  (org A)
  -> 201 {id, botId, version:"1.0.0", schemaVersion:"2026-01", canvas:{...}, flowIr:{...}, createdAt, updatedAt}
POST /bots/<botId>/versions  (SAME payload again, org A)
  -> 409 {"message":"Version 1.0.0 already exists for this bot","error":"Conflict","statusCode":409}
POST /bots/<botId>/versions {"version":"2.0.0", canvas: <valid>, flowIr: <valid, flowIr.version still "1.0.0">}  (org A)
  -> 400 {"message":"version must equal flowIr.version","details":[{"field":"version","expected":"1.0.0","received":"2.0.0"}]}
GET  /bots/<botId>/versions                     (org A) -> 200 PageResult<BotVersion>, total:1
GET  /bots/<botId>/versions/1.0.0               (org A) -> 200 {full BotVersion}
PATCH  /bots/<botId>/versions/1.0.0             (org A) -> 404   (route does not exist)
DELETE /bots/<botId>/versions/1.0.0             (org A) -> 404   (route does not exist)

--- tenant isolation: register org B, use ITS token against org A's resources ---
POST /auth/register {"email":"orgb@...","organizationName":"Org B"}  -> 201, org B token
GET    /projects/<A's projectId>                (org B token) -> 404
GET    /bots/<A's botId>                        (org B token) -> 404
GET    /bots?projectId=<A's projectId>          (org B token) -> 404 {"message":"Project not found"}   <- parent-verify, not empty page
POST   /bots {"projectId":"<A's projectId>","name":"hijack"}  (org B token) -> 404 {"message":"Project not found"}
GET    /bots/<A's botId>/versions               (org B token) -> 404
GET    /organizations/me                        (org B token) -> 200 {"id":"<B's own id>","name":"Org B",...}   <- never leaks A
GET    /projects/not-a-uuid                     (org B token) -> 400 {"message":["projectId must be a UUID"]}   <- NOT a 500
GET    /organizations                           (org B token) -> 404   (no list route)
DELETE /organizations/me                        (org B token) -> 404   (no delete route)

--- full CRUD + cascade + whitelist, back on org A ---
PATCH  /projects/<projectId> {"name":"Renamed Project"}  -> 200, updatedAt bumped
PATCH  /organizations/me     {"name":"Renamed Org"}      -> 200, updatedAt bumped
PATCH  /bots/<botId>         {"description":"updated"}   -> 200
DELETE /bots/<botId>                                     -> 204
GET    /bots/<botId>  (same id, after delete)             -> 404
DELETE /projects/<projectId>  (cascades away the already-deleted bot's project) -> 204
POST   /projects {"name":"x","bogusField":true}          -> 400 {"message":["property bogusField should not exist"]}   <- global ValidationPipe forbidNonWhitelisted confirmed live, not just unit-tested
```

**No `password_hash`/`passwordHash` string appears anywhere** in the running app's stdout/stderr log captured during this entire session (`rg -i "password_hash|passwordHash"` against the captured log → no match) — consistent with Batch 2's `DUMMY_HASH` verification and the proposal's "No response body or log line ever contains `password_hash`" success criterion.

Teardown: `kill` on the `node dist/main.js` process, `docker rm -f domain-persistence-smoke` — no leftover state.

### Verification Commands Run (all real, no fallback)

```bash
pnpm install                                                          # clean
cd apps/control-plane-api
npx tsc -p tsconfig.json --noEmit                                     # clean
npx tsc -p tsconfig.build.json --noEmit                                # clean
npx eslint . --max-warnings 0                                          # clean
npx tsc -p tsconfig.build.json                                         # real build -> dist/
NODE_OPTIONS=--experimental-vm-modules npx jest --config jest.config.mjs
  # 3/3 passing — test/app.module.spec.ts resolves the REAL AppModule now
  # wired with DatabaseModule + AuthModule + all 4 feature modules + the
  # global APP_GUARD, with zero DI resolution errors. This is a strong
  # structural signal on top of the live boot: every provider in the full
  # graph (OrganizationsRepository, ProjectsRepository x2 consumers via
  # BotsModule's import, BotsRepository via BotVersionsModule's import,
  # JwtAuthGuard's Reflector dependency, etc.) resolves correctly.
cd /home/cgsolis-cal-r2/Documentos/proyectos/personal/Bot-Genesis
npx turbo run lint typecheck test build --filter=@bot-genesis/control-plane-api --filter=@bot-genesis/shared-types --filter=@bot-genesis/flow-schema --force
  # 11/11 tasks successful
# + the full live docker/migrate/boot/curl smoke test transcribed above
```

### Remaining Tasks

- [ ] Phase 8: Dockerfile
- [ ] Phase 9: CI Wiring
- [ ] Phase 10: docker-compose.yml
- [ ] Phase 11: Unit Testing (`*.spec.ts` — none written yet for Organizations/Projects/Bots/BotVersions services/mappers, nor `esm-interop.spec.ts`, `auth.service.spec.ts`, `jwt-auth.guard.spec.ts`, `current-user.decorator.spec.ts`; deliberately deferred, per its own phase scope)
- [ ] Phase 12: Integration Testing (`*.int-spec.ts` + harness — this batch's live curl smoke test covers the same *scenarios* Phase 12's specs will assert programmatically, but is not a substitute for the committed, repeatable test suite)
- [ ] Phase 13: Final Verification

### Status

54/54 tasks in Phase 1–7 complete (1.1–1.10, 2.1–2.9, 3.1–3.4, 4.1–4.6, 5.1–5.11, 6.1–6.7, 7.1–7.3). The app is now a real, runnable, authenticated CRUD API — booted for real against a real Postgres and exercised end-to-end via curl in this batch, not just type-checked. Ready for the next apply batch (Phase 8 onward).

## Orchestrator Verification (post-batch, independent re-run)

Full independent re-run: `pnpm install` clean, `npx turbo run lint test build --filter=@bot-genesis/control-plane-api --force` → **7/7 green** (existing 3 Jest tests still pass, now with the FULL `AppModule` — `DatabaseModule`+`AuthModule`+4 feature modules — actually wired in, a stronger DI-resolution signal than Batch 1-2's partial wiring). Confirmed the exact route list via a fresh boot's `RouterExplorer` logs: `organizations` has ONLY `GET/PATCH /me` (no list, no delete); `bot-versions` has ONLY `GET`/`POST /versions` + `GET /versions/:version` (no PATCH/DELETE at all) — matches the design's CRUD verb table exactly, confirmed by absence in the log, not just by code inspection.

**Independent end-to-end curl test against a freshly-created, isolated Postgres** (own container, not reusing prior state): register org A + org B → both get real JWTs → org A creates a project + a bot → org A lists (real `PageResult` shape: `items`/`page`/`pageSize`/`total`) → **org B is 404'd on every cross-org attempt**: reading A's project, deleting A's project, creating a bot under A's project → **all 404**, not 403 (confirms the anti-enumeration design decision is actually implemented, not just documented) → created a `BotVersion` with an invalid `canvas.nodes` (string instead of array) → real **400** with the actual Ajv error (`instancePath: "/nodes"`, `keyword: "type"`) → created a valid one → real **201**, data persisted with correct nested shape → re-posted the identical version → real **409** (`"Version 0.1.0 already exists for this bot"`) → confirmed `PATCH /bots/:id/versions/:version` is a genuine 404 (route doesn't exist, not a 405) → deleted the bot → real **204**, then `GET` on it → real **404** → grepped the full boot log for `password` → zero matches.

**Two real DTO-shape facts surfaced during this test that were true but not explicitly called out in the batch's own summary** (not bugs — reasonable, deliberate validation — but worth recording since `studio-web`/API consumers will need these exact shapes):
1. `POST /auth/register` requires `organizationName` (1-200 chars) in addition to `email`/`password` — makes sense, this is what names the bootstrapped Organization, but wasn't spelled out in the batch summary's endpoint list.
2. `GET /bots` requires a `projectId` query parameter (`@IsUUID`) — there is no "list all bots across my org" endpoint, only project-scoped listing. Also makes sense (bots are always fetched in a project context) but is a real API contract detail, not just an implementation nuance.

Both are correct, deliberate validation choices consistent with the design's org/project-scoping model — recorded here so Phase 12's integration tests and any future frontend work don't have to rediscover them by trial and error.

Cleaned up fully: app process killed, verification Postgres container removed, temp token files deleted. Proceeding straight to Batch 4 (Phase 8-10: Dockerfile, CI, docker-compose) per "todo de largo."

## Batch 4 (Phase 8–10: Dockerfile, CI Wiring, docker-compose.yml)

**Mode**: Standard (Strict TDD not active for this project)

### Pre-existing state found at batch start (important, not caused by this batch)

Before touching anything, `apps/control-plane-api/Dockerfile` already contained two substantial fixes explicitly labeled in its own comments as done **"in Batch 4 — real bug found via a from-scratch build"**:
1. The `uv` binary copied from `ghcr.io/astral-sh/uv:0.5.11` into the `base` stage, with a comment explaining `pnpm turbo run build` transitively runs each dual-language package's `codegen.mjs`, which shells out to `uv run --with datamodel-code-generator …` — without `uv` on `PATH` this failed `ENOENT`.
2. `runner`'s `COPY --from=builder /repo/packages ./packages` (not `--from=prod-deps`), with a comment explaining `prod-deps` never runs `codegen`/`tsc` so it has no `packages/*/dist`, and that this was "confirmed broken with a real `ERR_MODULE_NOT_FOUND: .../dist/generated/types.js` boot failure before this fix."

Neither fix is reflected in any prior batch's section of this document (Batches 1–3 above never mention touching the Dockerfile), and there was also a pre-existing `bot-genesis-control-plane-api:latest` image on this host's Docker daemon (built before this session, evidenced by `docker images`) plus a note that the checked-out `Dockerfile`'s mtime (Jul 25 22:46) predates this session. **Conclusion**: a prior attempt at this exact batch already ran real, working Docker debugging (both fixes are sound and independently re-verified by this batch's own from-scratch build below) but was interrupted before its `apply-progress.md`/`tasks.md` update was ever persisted. Flagging this honestly rather than silently re-claiming that work as new. This batch's own scope (8.1–8.3) builds on top of that pre-existing, verified-sound state; it did not need to be redone, only the drizzle `COPY` line (8.1) was still missing and is this batch's actual new contribution.

### Completed Tasks

**Phase 8 — Dockerfile**
- [x] 8.1 Added `COPY --from=builder /repo/apps/control-plane-api/drizzle ./apps/control-plane-api/drizzle` to the `runner` stage, with the exact migrate-entrypoint comment from design.md's diff (`docker compose run --rm control-plane-api node apps/control-plane-api/dist/database/migrate.js`)
- [x] 8.2 Confirmed, no code change needed: `builder` stage only runs `pnpm turbo run build --filter=@bot-genesis/control-plane-api` (→ `codegen` + `tsc`), never `drizzle-kit`; `package.json` has `drizzle-orm`/`pg` in `dependencies` and `drizzle-kit` only in `devDependencies` (verified via a real `python3 -c "json.load(...)"` parse, not eyeballed); no `--no-optional` anywhere in the Dockerfile's `pnpm install` invocations (both `deps` and `prod-deps` stages checked)
- [x] 8.3 Ran a real `--no-cache` image build (see Verification below) and smoke-tested `@node-rs/argon2` inside the built image — real output `$argon2id$v=19$m=19456,t=2,p=1$Ahz7nGlyr1G8WjAUoy5HLQ$KX8SSU6J3y4afwKEleJ2VSNmOY1qgqQtFlaJnAroGIg`

**Phase 9 — CI Wiring**
- [x] 9.1 `.github/workflows/ci.yml` `node` job: added `services.postgres` — `pgvector/pgvector:pg17`, `env` matching `docker-compose.yml`'s postgres credentials exactly (`POSTGRES_USER/PASSWORD/DB=botgenesis`), `ports: [5432:5432]`, and GitHub Actions' own `options:`-based healthcheck syntax (`--health-cmd "pg_isready -U botgenesis -d botgenesis" --health-interval 5s --health-timeout 5s --health-retries 10`) — **not** a compose-style `healthcheck:` block, which GitHub Actions' service-container schema does not accept
- [x] 9.2 Added job-level `env:` (`DATABASE_URL: postgres://botgenesis:botgenesis@localhost:5432/botgenesis` — `localhost`, not the compose-network hostname `postgres`, because CI steps run directly on the runner host, not inside a container on the service's network; `JWT_SECRET: ci-only-insecure-secret-change-me`; `JWT_EXPIRES_IN: 1h`)
- [x] 9.3 Added step `pnpm --filter @bot-genesis/control-plane-api db:migrate` immediately after the existing `pnpm turbo run lint typecheck test build` step, with a comment explaining the ordering requirement from design.md (`migrate.ts` type-checks against `flow-schema`'s built `.d.ts` via the `--loader ts-node/esm` mechanism)
- [x] 9.4 Added step `pnpm turbo run test:integration` immediately after `db:migrate`
- [x] Confirmed the `python` job is byte-for-byte untouched (same 6 steps: checkout, setup-uv, `uv sync`, `ruff check`, `ruff format --check`, `pytest`) — verified via a parsed diff of `data['jobs']['python']['steps']`, not just a visual scan

**Phase 10 — docker-compose.yml**
- [x] 10.1 Added `JWT_SECRET: "dev-only-insecure-secret-change-me"` and `JWT_EXPIRES_IN: "1h"` under `control-plane-api`'s `environment` block, with the exact dev-only/ADR-0009 comment from design.md's diff

### Files Changed

| File | Action | What Was Done |
|------|--------|----------------|
| `apps/control-plane-api/Dockerfile` | Modified | +1 `COPY` line (drizzle folder) + comment, in `runner` stage |
| `.github/workflows/ci.yml` | Modified | +`services.postgres`, +job-level `env`, +2 steps (`db:migrate`, `test:integration`) on the `node` job; `python` job untouched |
| `docker-compose.yml` | Modified | +`JWT_SECRET`/`JWT_EXPIRES_IN` dev-only env vars on `control-plane-api` |

### Deviations from Design

None. All three diffs match design.md's literal snippets (Dockerfile diff, docker-compose.yml diff) or its precise prose spec (CI wiring, which design.md described in prose/proposal rather than a literal YAML snippet — the GitHub Actions `services:`/`options:` syntax used here is the correct idiomatic translation of design.md's "Postgres service + `db:migrate` + `test:integration` on the `node` job, matching compose" requirement, and matches proposal.md's own Risk-mitigation line verbatim: "Service `health-cmd pg_isready` + explicit `db:migrate` step ordered before `test:integration`").

### Issues Found

1. See "Pre-existing state found at batch start" above — a real, undocumented prior Dockerfile session. Not a defect in this batch's own work; flagged for the record.
2. This sandbox's **default Docker bridge network has no build-time egress** (a recurring, documented limitation across this change's and the prior `scaffold-monorepo` change's batches): a first `docker build --no-cache` attempt failed at `pnpm install` inside both the `deps` and `prod-deps` stages with `ConnectTimeoutError` to `registry.npmjs.org`. The **host** itself has working network (confirmed via `curl https://registry.npmjs.org` and `docker pull hello-world`, both succeeding). Retried with `docker build --network=host --no-cache …`, which succeeded completely, real 5/5 turbo tasks executing fresh in the `builder` stage (codegen + build for `flow-schema`, `shared-types`, `control-plane-api`) plus all `runner` COPY layers including the new drizzle line. This is a sandbox networking quirk, not a Dockerfile defect — the Dockerfile itself needs no `--network=host` in a normal CI/CD environment with standard bridge-network egress.

### Real, Hands-On Verification (all real, no fallback — being explicit about exactly which path was used per the instructions)

**8.1–8.3, Docker build** — a genuine `docker build --no-cache --network=host` from a clean state (`--no-cache` forces every layer including `pnpm install`/`turbo build` to re-run, not reuse any cached layer):
```bash
docker build --network=host --no-cache -f apps/control-plane-api/Dockerfile -t bot-genesis-control-plane-api:batch4-test .
# 5/5 turbo tasks executed (0 cached): shared-types:codegen, flow-schema:codegen,
# flow-schema:build, shared-types:build, control-plane-api:build — all fresh
# runner COPY layers succeeded, including the new drizzle line (step 27)
```
Post-build image inspection (all real `docker run`, not assumed):
```bash
docker run --rm --entrypoint sh <image> -c "ls -la /repo/apps/control-plane-api/drizzle/meta"
# -> 0000_snapshot.json, _journal.json present

docker run --rm --entrypoint sh <image> -c "cd /repo/apps/control-plane-api && node -e \"require.resolve('drizzle-orm'); require.resolve('pg')\""
# -> resolves to /repo/node_modules/.pnpm/drizzle-orm@0.38.4.../drizzle-orm/index.cjs and .../pg/lib/index.js

docker run --rm --entrypoint sh <image> -c "cd /repo/apps/control-plane-api && node -e \"try{require.resolve('drizzle-kit')}catch(e){console.log('ABSENT:',e.code)}\""
# -> ABSENT: MODULE_NOT_FOUND   (drizzle-kit correctly excluded from the --prod runner)

docker run --rm --entrypoint sh <image> -c "cd /repo/apps/control-plane-api && node -e \"require('@node-rs/argon2').hash('smoketestpassword').then(h=>console.log(h))\""
# -> $argon2id$v=19$m=19456,t=2,p=1$Ahz7nGlyr1G8WjAUoy5HLQ$KX8SSU6J3y4afwKEleJ2VSNmOY1qgqQtFlaJnAroGIg
```

**9.1–9.4, CI YAML validity** — parsed with real tools, not eyeballed:
```bash
python3 -c "import yaml; yaml.safe_load(open('.github/workflows/ci.yml'))"   # parses clean
# + downloaded and ran the REAL official GitHub Actions static analyzer:
curl -sL https://github.com/rhysd/actionlint/releases/download/v1.7.12/actionlint_1.7.12_linux_amd64.tar.gz | tar xz actionlint
./actionlint .github/workflows/ci.yml
# -> zero issues, zero output (actionlint prints nothing and exits 0 on a clean file)
```

**10.1, docker-compose.yml validity**:
```bash
docker compose config
# -> full merged config prints clean; control-plane-api.environment shows
#    JWT_EXPIRES_IN: 1h and JWT_SECRET: dev-only-insecure-secret-change-me
```

**End-to-end `docker compose up` against the real `DatabaseModule`/`AuthModule` wiring** — per the batch's explicit instruction to actually attempt this, not just validate syntax. Both host ports 5432 and 3001 were already occupied on this shared sandbox by unrelated containers (confirmed via `ss -ltn` and `docker ps`), so used a **scratch-only** compose override file (`/tmp/.../scratchpad/compose.override.yml`, never touching the committed `docker-compose.yml`) remapping to host ports 5445/3011 and pointing `control-plane-api` at the just-built `:batch4-test` image (`ports: !reset []` / `ports: !override [...]` — the compose-spec reset/override YAML tags were needed because compose's default merge behavior for list-typed keys like `ports` is to *concatenate*, not replace, which first attempt discovered the hard way — plain re-declaring `ports:` in the override still tried to also bind host `5432`/`3001` and failed with `address already in use`):
```bash
docker compose -p domain-persistence-batch4-smoke -f docker-compose.yml -f compose.override.yml up -d postgres control-plane-api
# -> postgres: Healthy; control-plane-api: Started

docker logs domain-persistence-batch4-smoke-control-plane-api-1
# -> full real boot log: PassportModule, ConfigModule x2, AppModule, JwtModule,
#    DatabaseModule, HealthModule, AuthModule, OrganizationsModule,
#    ProjectsModule, BotsModule, BotVersionsModule all initialize; full 15-route
#    RouterExplorer table printed; "Nest application successfully started";
#    "[control-plane-api] listening on port 3001"

curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3011/health   # -> 200
curl -s http://localhost:3011/health
# -> {"status":"ok","service":"@bot-genesis/control-plane-api","schemaVersion":"2026-01","nodeEnv":"production","recentChecks":{"items":["ok"],"page":1,"pageSize":1,"total":1}}

docker compose -f docker-compose.yml -f compose.override.yml run --rm control-plane-api node apps/control-plane-api/dist/database/migrate.js
# -> real MigrationModule boot -> "[db:migrate] applying migrations from
#    /repo/apps/control-plane-api/drizzle" -> "[db:migrate] migrations applied"
#    (this is the exact load-bearing proof that task 8.1's COPY line works:
#    migrate.js resolved ../../drizzle from dist/database/ to the real,
#    just-COPY'd drizzle/ folder inside the deployed image and found
#    meta/_journal.json + the .sql file on disk, at runtime, in a container)

docker exec domain-persistence-batch4-smoke-postgres-1 psql -U botgenesis -d botgenesis -c '\dt'
# -> all 5 tables: bot_versions, bots, organizations, projects, users

curl -s -X POST http://localhost:3011/auth/register -H 'Content-Type: application/json' \
  -d '{"email":"batch4@example.com","password":"batch4-smoke-test-pw","organizationName":"Batch4 Smoke Org"}'
# -> real 201 with {"accessToken":"eyJ...","tokenType":"Bearer"} — real JWT

curl -s -o /dev/null -w "unauth /projects -> %{http_code}\n" http://localhost:3011/projects
# -> unauth /projects -> 401
```

Teardown, fully clean — no leftover state:
```bash
docker compose -p domain-persistence-batch4-smoke -f docker-compose.yml -f compose.override.yml down -v
docker rmi bot-genesis-control-plane-api:batch4-test
# confirmed via `docker ps -a --filter name=domain-persistence-batch4-smoke` (empty)
# and `docker volume ls --filter name=domain-persistence-batch4-smoke` (empty)
```

**Note on the pre-existing `bot-genesis-control-plane-api:latest` image**: this tag (built before this session, per the pre-existing-state note above) was left untouched — it predates the new drizzle `COPY` line and is stale relative to the current Dockerfile. It was not part of this batch's scope to rebuild/retag; only `:batch4-test` (this batch's own from-scratch verification build) was created and then removed during cleanup. If a real deployable `:latest` is needed, it should be rebuilt from the current Dockerfile — flagging for `sdd-verify`/Phase 13 in case a later batch assumes `:latest` already reflects this change.

### Remaining Tasks

- [ ] Phase 11: Unit Testing
- [ ] Phase 12: Integration Testing
- [ ] Phase 13: Final Verification

### Status

64/64 tasks in Phase 1–10 complete (1.1–1.10, 2.1–2.9, 3.1–3.4, 4.1–4.6, 5.1–5.11, 6.1–6.7, 7.1–7.3, 8.1–8.3, 9.1–9.4, 10.1). Dockerfile ships committed migrations at runtime, CI now has a real Postgres service + migrate + integration-test steps (validated with the real `actionlint` tool, zero issues), and dev compose carries JWT defaults. All three changes verified with a genuine `docker build --network=host --no-cache`, a genuine `docker compose up` against the real `AppModule` (not a stub), a genuine migration run inside the deployed image, and real curl traffic — not just static review. Ready for the next apply batch (Phase 11 onward: unit + integration tests, then Phase 13 final verification).

## Orchestrator Verification (post-batch, independent re-run)

Independently reproduced the sub-agent's `--network=host` technique for build-time container network egress (the same recurring sandbox limitation as prior changes — the default bridge network gives containers no DNS/egress, but `--network=host` routes container traffic through the host's own working network stack).

- `python3 -c "import yaml; ..."` — `.github/workflows/ci.yml` parses cleanly; confirmed `node`/`python` jobs still have no `needs:` between them (genuinely parallel).
- `docker compose config` — clean.
- **Real `docker build --network=host --no-cache -f apps/control-plane-api/Dockerfile .`** — full from-scratch build, **5/5 turbo tasks re-executed, 0 cached** (flow-schema codegen+build, shared-types codegen+build, control-plane-api build). Confirmed inside the resulting image: `apps/control-plane-api/drizzle/{0000_cloudy_jocasta.sql, meta/}` present (committed migrations ship at runtime as designed); `node_modules/.pnpm` contains `drizzle-orm@0.38.4` but no `drizzle-kit` entry (dev-only tool correctly excluded from the prod install).
- **Real deploy simulation**: started a fresh, isolated `pgvector/pgvector:pg17` container on a dedicated Docker network, ran `node apps/control-plane-api/dist/database/migrate.js` **from inside the just-built image** against it — real `[db:migrate] migrations applied` log, not a local dev-environment shortcut. Then booted the same image as a real container on that network — real `AppModule` boot log showing all 4 feature-module route tables + health, `curl /health` → real 200 JSON.
- Full teardown: removed the running container, the Postgres container, the dedicated network, and the built image itself (`docker rmi`) — zero leftover state.

This independently confirms the Dockerfile/CI/compose changes work end-to-end from a genuine cold build, not just via pre-built images (unlike some earlier verification passes in the prior `scaffold-monorepo` change, where build-time egress simply wasn't available at all). Proceeding straight to Batch 5 (Phase 11-13: unit tests, integration tests, final verification — the last batch) per "todo de largo."

## Batch 5 (Phase 11–13: Unit Testing, Integration Testing, Final Verification) — FINAL BATCH

**Mode**: Standard (Strict TDD not active for this project)

### Completed Tasks

**Phase 11 — Unit Testing**
- [x] 11.1 `test/esm-interop.spec.ts` — `pg` default-import+destructure yields a real `Pool` constructor; `passport-jwt`'s `ExtractJwt.fromAuthHeaderAsBearerToken`/`Strategy` are callable; `@node-rs/argon2`'s `hash`/`verify` are callable and produce/verify a real `$argon2` PHC string
- [x] 11.2 `src/auth/auth.service.spec.ts` — register hashes the password (never forwards plaintext, real argon2id via `@node-rs/argon2`) and returns only `{accessToken,tokenType}`; duplicate-email `23505` → `ConflictException`; non-unique-violation errors rethrown unchanged; login: valid creds → token; wrong password → `UnauthorizedException` (real `verify()` path, never throws); unknown email → same `UnauthorizedException`, hitting the real `DUMMY_HASH` anti-enumeration path; unknown-email and wrong-password branches produce byte-identical `"Invalid credentials"` messages
- [x] 11.3 `src/auth/jwt-auth.guard.spec.ts` — `@Public()` short-circuits to `true` WITHOUT calling `super.canActivate` (spied on the parent prototype); absent/false metadata delegates to `super.canActivate`; `getAllAndOverride` called with `[handler, class]` exactly as design.md specifies
- [x] 11.4 `src/auth/current-user.decorator.spec.ts` — official Nest `getParamDecoratorFactory` pattern (via `ROUTE_ARGS_METADATA`) extracts the real factory without refactoring source; returns `request.user` when present; throws `UnauthorizedException` when absent
- [x] 11.5 `src/bot-versions/bot-versions.service.spec.ts` — real (unmocked) `validateCanvas`/`validateFlowIr` from `@bot-genesis/flow-schema` exercise the actual gating pipeline: invalid canvas/flowIr → `BadRequestException` **and** `repository.create` never called; `version !== flowIr.version` → `BadRequestException`, never called; parent-bot-not-in-org → `NotFoundException` before any validation; valid payload → `repository.create` called with `schemaVersion` DERIVED from `canvas.schemaVersion` (never client-supplied); `23505` → `ConflictException`
- [x] 11.6 Mapper unit tests — `organization.mapper.spec.ts`, `project.mapper.spec.ts`, `bot.mapper.spec.ts`, `bot-version.mapper.spec.ts`: each asserts `Date` → ISO-8601 string, and a row with an extra/unexpected property (incl. a simulated `passwordHash`/`organizationId`-on-bots leak) never reaches the DTO — proves the field-by-field, never-spread mapper discipline is real, not just a comment
- [x] 11.7 `organizations.service.spec.ts`, `projects.service.spec.ts`, `bots.service.spec.ts` (+ `bot-versions.service.spec.ts` from 11.5) — each service tested with its repository mocked via `@nestjs/testing`'s `Test.createTestingModule`; `BotsService` tests specifically assert the parent-project-ownership check runs BEFORE `findMany`/`create` (404s, repository never called, not an empty page)

**Real, load-bearing discovery this batch**: this app's Jest ESM setup (`ts-jest/presets/default-esm` + `NODE_OPTIONS=--experimental-vm-modules`) does NOT auto-inject the `jest` global into a test file's module scope (only `describe`/`it`/`expect` are auto-injected) — every `*.spec.ts` using `jest.fn()`/`jest.spyOn()` must `import { jest } from "@jest/globals"` explicitly. Confirmed via a real, minimal red→green repro (`const fn = jest.fn()` → `ReferenceError: jest is not defined` without the import; passes with it). Stacked on top: `@jest/globals`' `jest.fn()`/`jest.Mock` are strictly typed via `jest-mock`'s `Mock<T extends FunctionLike = UnknownFunction>` (not `@types/jest`'s old permissive `Mock<T=any>`) — a bare `jest.fn()` defaults `T` to a non-Promise-returning signature, so `mockResolvedValue`'s `ResolveType<T>` collapses to `never`, a real, reproduced `tsc` error (not a hypothetical). Fixed by adding `@jest/globals` as an explicit devDependency (was previously only a transitive/hoisted dependency of `jest` itself — importing it directly without declaring it would be a phantom dependency under this repo's own stated discipline) and centralizing the one sanctioned `any` in a new shared test utility, `test/mock-fn.ts` (`AnyMock` type + `mockFn()` helper), imported by every `*.spec.ts` that needs a loosely-typed repository double, rather than repeating the escape hatch per file.

**Phase 12 — Integration Testing (real Postgres, no shortcuts)**
- [x] 12.1 `test/integration/harness.ts` — `createHarness()` boots the REAL `AppModule` via `Test.createTestingModule` + the real global `ValidationPipe`, exposing `{app, db, http}` (`http` = `supertest(app.getHttpServer())`); `truncateAll()` (`TRUNCATE bot_versions, bots, projects, users, organizations RESTART IDENTITY CASCADE`); `seedOrg(h, label)` — the real public path (`POST /auth/register` → `GET /organizations/me` to learn the bootstrapped `organizationId`), never a direct DB insert; `validCanvas()`/`validFlowIr()`/`validVersionPayload()` fixture helpers (same shape as `packages/flow-schema/test/validators.test.ts`'s own fixtures)
- [x] 12.2 `test/integration/tenant-isolation.int-spec.ts` — 16 tests. Every verb (GET/PATCH/DELETE/POST) checked for Project, Bot, and BotVersion, not just GET; every mutation attempt asserts the DB row directly (`h.db.select()...`), not just the HTTP status; covers no-token→401 (not 404), `/health` still public, `GET /organizations/me` never leaks org B's id, and a sanity check that A updating its OWN org can't be used to spoof B's row
- [x] 12.3 `test/integration/crud.int-spec.ts` — 12 tests. Register→login→token round-trip; duplicate-email 409; wrong-password 401; full Project CRUD (create→list→get→update→delete→404-after-delete); full Bot CRUD (project-scoped); BotVersion list/get/create succeed but PATCH/DELETE genuinely 404 (route absent, row unchanged — verified via direct `select`); Organization has no list/delete route; duplicate `(bot_id,version)` → real `23505`→409; cascade delete (deleting a project removes its bots AND versions, verified via direct `select`, not just the HTTP response); non-UUID path param → 400 never 500; global `ValidationPipe`'s `forbidNonWhitelisted` rejects an unknown body field live
- [x] 12.4 `test/integration/bot-versions-validation.int-spec.ts` — 4 tests. Invalid canvas/flowIr → 400 with real Ajv `instancePath`/`keyword` in the body **and** `count(*) from bot_versions` stays 0 (direct DB assertion, not just the HTTP response); `version !== flowIr.version` → 400, persists nothing; valid payload persists with `schema_version` DERIVED as `"2026-01"`, and the JSONB stored in Postgres, read back through Drizzle, is re-validated through the SAME real `validateCanvas` and is still valid (genuine round-trip, not assumed)
- [x] 12.5 Full-hierarchy scenario — folded into `crud.int-spec.ts`'s cascade-delete test (Project→Bot→BotVersion created under one org, then the FK/cascade chain verified by direct query after delete) rather than a separate file, per the task's own "fold into crud.int-spec.ts or new file" option

**Exact pass/fail counts, run for real against an isolated `pgvector/pgvector:pg17` container (port 5450, not reusing any prior state)**, via the actual `pnpm run test:integration` script AND via `npx turbo run test:integration --filter=@bot-genesis/control-plane-api` (both produce identical results, confirming the Turbo 2 strict-`env` wiring from Batch 1 still works):
```
Test Suites: 3 passed, 3 total
Tests:       32 passed, 32 total
Snapshots:   0 total
Time:        ~4.3s
```
Exact per-file counts (verified against Jest's own `--verbose` output, not estimated): `tenant-isolation.int-spec.ts` 16, `crud.int-spec.ts` 12 (3 top-level + 9 inside its "every endpoint" describe block), `bot-versions-validation.int-spec.ts` 4 → 16+12+4 = 32, matching Jest's own printed total exactly.

### Files Changed

| File | Action | What Was Done |
|------|--------|----------------|
| `apps/control-plane-api/package.json` | Modified | +`@jest/globals ^29.7.0` devDependency (see the Jest ESM discovery above) |
| `apps/control-plane-api/test/mock-fn.ts` | Created (NEW, not itself a task line) | `AnyMock` type + `mockFn()` helper — the one centralized, documented `any` for hand-rolled test-double repositories |
| `apps/control-plane-api/test/esm-interop.spec.ts` | Created | Task 11.1 |
| `apps/control-plane-api/src/auth/auth.service.spec.ts` | Created | Task 11.2 |
| `apps/control-plane-api/src/auth/jwt-auth.guard.spec.ts` | Created | Task 11.3 |
| `apps/control-plane-api/src/auth/current-user.decorator.spec.ts` | Created | Task 11.4 |
| `apps/control-plane-api/src/bot-versions/bot-versions.service.spec.ts` | Created | Task 11.5 |
| `apps/control-plane-api/src/organizations/organization.mapper.spec.ts` | Created | Task 11.6 |
| `apps/control-plane-api/src/projects/project.mapper.spec.ts` | Created | Task 11.6 |
| `apps/control-plane-api/src/bots/bot.mapper.spec.ts` | Created | Task 11.6 |
| `apps/control-plane-api/src/bot-versions/bot-version.mapper.spec.ts` | Created | Task 11.6 |
| `apps/control-plane-api/src/organizations/organizations.service.spec.ts` | Created | Task 11.7 |
| `apps/control-plane-api/src/projects/projects.service.spec.ts` | Created | Task 11.7 |
| `apps/control-plane-api/src/bots/bots.service.spec.ts` | Created | Task 11.7 |
| `apps/control-plane-api/test/integration/harness.ts` | Created | Task 12.1 |
| `apps/control-plane-api/test/integration/tenant-isolation.int-spec.ts` | Created | Task 12.2 |
| `apps/control-plane-api/test/integration/crud.int-spec.ts` | Created | Task 12.3 |
| `apps/control-plane-api/test/integration/bot-versions-validation.int-spec.ts` | Created | Task 12.4 |
| `openspec/changes/domain-persistence/tasks.md` | Modified | All Phase 11–13 boxes checked `[x]` |

### Deviations from Design

1. **`@jest/globals` added as an explicit devDependency — not itself named in design.md/tasks.md**, because design.md's testing-strategy code snippets predate discovering the real ESM `jest`-global gap (design.md's own unit-tier snippets show bare `jest.fn()` with no import, which does NOT work in this repo's actual ESM Jest runtime — confirmed by reproducing the failure literally as written). This is a genuine environment finding, not a design error: `ts-jest`'s ESM preset + `--experimental-vm-modules` is exactly what design.md/tasks.md specify (Phase 1's `jest.config.mjs`), and the `jest`-not-auto-injected behavior is Jest's own documented ESM limitation, unavoidable under that combination. Declaring `@jest/globals` explicitly (rather than relying on it resolving as a hoisted transitive dependency of `jest`) follows this repo's own phantom-dependency discipline (same reasoning as Batch 3's `ValidationResult<unknown>` deviation for `ajv`).
2. **`crud.int-spec.ts` folds the "full-hierarchy" scenario (task 12.5) into its own cascade-delete test rather than a separate file** — tasks.md itself offered this as an explicit option ("fold into `crud.int-spec.ts` or new file"). A dedicated file would have duplicated the same Project→Bot→BotVersion setup already present in three other tests in the same file.
3. **`seedOrg()` learns `organizationId` via a real `GET /organizations/me` call, not by decoding the JWT** — `AuthTokenResponse` deliberately contains only `{accessToken, tokenType}` (Batch 2's own decision), so the harness has no organizationId to work with until it asks the API for it, exactly like a real client would. This also means every integration test transitively re-exercises `GET /organizations/me` on every `beforeEach`, which is a feature, not a cost.

### Issues Found (and fixed, this batch)

1. The Jest ESM `jest`-not-a-global gap described above — found via a real `ReferenceError`, not suspected, fixed with `@jest/globals` + centralized `AnyMock`/`mockFn()`.
2. `jest.Mock`/`jest.fn()` without an explicit function-signature generic collapses `.mockResolvedValue()`'s parameter type to `never` under `@jest/globals`' stricter `jest-mock`-based types — found via a real `tsc` error, fixed with the `(...args: any[]) => any` loose-signature pattern centralized in `test/mock-fn.ts`.
3. `createParamDecorator`-based decorators (`CurrentUser`) cannot be unit-tested by simply calling them — `@decorator()` used as a bare `ParameterDecorator` type fails to compile (`TFactory` is a decorator FACTORY, not a decorator). Fixed using Nest's own official testing pattern (`ROUTE_ARGS_METADATA` extraction) rather than refactoring the production source file.
4. A destructured `const [{ value: count }] = ...` in `bot-versions-validation.int-spec.ts` shadowed the imported `count()` drizzle-orm function within its own initializer (`TS2448`/`TS7022`) — renamed the destructured binding to `total`.

None of these were papered over — every one reproduced as a real compiler/runtime error first, then was fixed and re-verified.

### Real, Hands-On Verification (Phase 11 — unit tier)

```bash
cd apps/control-plane-api
NODE_OPTIONS=--experimental-vm-modules npx jest --config jest.config.mjs
# Test Suites: 13 passed, 13 total
# Tests:       58 passed, 58 total
npx tsc -p tsconfig.json --noEmit         # clean
npx tsc -p tsconfig.build.json --noEmit   # clean
npx eslint . --max-warnings 0             # clean, 0 warnings (after centralizing the `any` in test/mock-fn.ts)
```

### Real, Hands-On Verification (Phase 12 — integration tier, real Postgres)

```bash
docker run --rm -d --name domain-persistence-batch5-pg -e POSTGRES_USER=botgenesis \
  -e POSTGRES_PASSWORD=botgenesis -e POSTGRES_DB=botgenesis -p 5450:5432 pgvector/pgvector:pg17
DATABASE_URL="postgres://botgenesis:botgenesis@localhost:5450/botgenesis" pnpm run db:migrate
# -> [db:migrate] migrations applied

DATABASE_URL="postgres://botgenesis:botgenesis@localhost:5450/botgenesis" \
JWT_SECRET="integration-test-secret-not-for-production" JWT_EXPIRES_IN="1h" \
pnpm run test:integration
# Test Suites: 3 passed, 3 total
# Tests:       32 passed, 32 total

# Also re-ran via the real turbo task (confirms Batch 1's strict-env-mode wiring):
DATABASE_URL="postgres://botgenesis:botgenesis@localhost:5450/botgenesis" \
JWT_SECRET="integration-test-secret-not-for-production" JWT_EXPIRES_IN="1h" \
npx turbo run test:integration --filter=@bot-genesis/control-plane-api --force
# Tasks: 5 successful, 5 total (codegen + build dependencies + the integration test itself)
```

### Real, Hands-On Verification (Phase 13 — final, from-scratch Success Criteria re-check)

Every proposal.md Success Criterion re-verified from a **genuinely fresh, isolated** `pgvector/pgvector:pg17` container (port 5451, separate from the integration-tier container above, torn down and recreated empty):

```bash
docker run --rm -d --name domain-persistence-verify-clean -e POSTGRES_USER=botgenesis \
  -e POSTGRES_PASSWORD=botgenesis -e POSTGRES_DB=botgenesis -p 5451:5432 pgvector/pgvector:pg17
docker exec domain-persistence-verify-clean psql -U botgenesis -d botgenesis -c '\dt'
# -> "Did not find any relations." (genuinely empty, confirmed before migrating)

DATABASE_URL="postgres://botgenesis:botgenesis@localhost:5451/botgenesis" pnpm --filter @bot-genesis/control-plane-api db:migrate
# -> [db:migrate] migrations applied
docker exec domain-persistence-verify-clean psql -U botgenesis -d botgenesis -c '\dt'
# -> 5 tables: bot_versions, bots, organizations, projects, users        (13.1 ✅)

pnpm run db:generate
# -> "No schema changes, nothing to migrate 😴", drizzle/ dir unchanged   (13.2 ✅)

npx tsc -p tsconfig.build.json && DATABASE_URL=... JWT_SECRET=... PORT=3902 node dist/main.js &
# real RouterExplorer log: exactly the 15-route table (org/project/bot/bot-version + health),
# NO PATCH/DELETE on bot-versions, NO list/delete on organizations                (13.6 ✅ for the route half)

curl round-trip (full transcript captured):
  GET  /projects (no token)                    -> 401                              (13.3 ✅ the 401 half)
  GET  /health   (no token)                    -> 200
  POST /auth/register {email,password,organizationName} -> 201, real JWT
  POST /auth/login     {email,password}                  -> 200, real JWT
  GET  /organizations/me (org A token)          -> 200 {id, name, createdAt, updatedAt}
  POST /projects  {name}                        -> 201
  GET  /projects                                -> 200 {items:[...], page:1, pageSize:20, total:1}  (13.7 ✅ PageResult shape)
  POST /bots      {projectId, name}             -> 201
  POST /bots/:id/versions  (bogus canvas+flowIr) -> 400 + real Ajv errors, listing schemaVersion/canvasId/nodes/edges missing + additionalProperties  (13.5 ✅)
  POST /bots/:id/versions  (valid canvas+flowIr, version "1.0.0") -> 201, schemaVersion:"2026-01" DERIVED
  PATCH  /bots/:id/versions/1.0.0               -> 404  (13.6 ✅ no route, not a 405)
  DELETE /bots/:id/versions/1.0.0               -> 404
  POST /auth/register (org B)                   -> 201, real JWT
  GET    /projects/:orgAsProjectId (org B token) -> 404
  DELETE /bots/:orgAsBotId         (org B token) -> 404                            (13.4 ✅, re-confirms 12.2's 32-test suite)

rg -i "password_hash|passwordHash" against the captured boot log -> no match             (13.8 ✅)

kill the app process; docker rm -f both verification containers -- zero leftover state

npx turbo run lint typecheck test build --force   (full monorepo, all 9 packages/apps)
# Tasks: 36 successful, 36 total                                                   (13.9 ✅ non-integration half)
# includes: flow-schema (build/test/codegen), shared-types (build/test/codegen),
# control-plane-api (lint/typecheck/test/build — 58/58 unit tests), export-import,
# flow-executor (pytest 6/6), runtime-api (pytest 7/7), standalone-runtime (pytest 2/2),
# studio-web (Next build + vitest 2/2)
```

CI's `node` job (`.github/workflows/ci.yml`, wired in Batch 4, unchanged this batch) runs the identical commands this batch just ran manually — `pnpm install --frozen-lockfile` → `pnpm turbo run lint typecheck test build` → `pnpm --filter @bot-genesis/control-plane-api db:migrate` → `pnpm turbo run test:integration` — against a real `pgvector/pgvector:pg17` service container. Every one of those four steps was independently re-run in this batch (against fresh, isolated containers, not reusing state) with the exact results shown above; `actionlint` already confirmed the YAML itself is syntactically valid in Batch 4. There is no way to literally trigger GitHub Actions from this sandbox, but every command the workflow runs has now been proven to pass, twice (Batch 4's initial wiring verification, and this batch's independent Phase 13 re-check).

### Remaining Tasks

None. All 9 phases (1–13), all tasks, are complete.

### Change Status

**`domain-persistence` is functionally complete.** All 9 phases / all tasks (1.1 through 13.9) are done and independently re-verified from a genuinely fresh state in this batch — not just carried forward from earlier batches' self-reports. Every proposal.md Success Criterion has a corresponding automated test (58 unit + 32 integration = 90 tests, all green) AND a from-scratch manual re-verification in Phase 13. `turbo run lint typecheck test build` is green across all 9 packages/apps in the monorepo. The one open item flagged in Batch 4 — the pre-existing, stale `bot-genesis-control-plane-api:latest` Docker image predating the drizzle `COPY` fix — is a deployment/tagging housekeeping item, not a functional gap; a fresh `:latest` build was not part of this batch's scope and should be produced whenever this change is actually deployed. Ready for `sdd-verify` (spec-by-spec scenario audit) and then `sdd-archive`.

## Orchestrator Verification (post-batch, independent re-run) — final gate for domain-persistence

Same discipline applied to every batch of this change, one last time:

- Confirmed `tasks.md`: **79/79 tasks `[x]`, 0 remaining.**
- Full clean rebuild (wiped `.turbo` + all generated/build output across the WHOLE monorepo, not just `control-plane-api`): `pnpm install` clean → `npx turbo run lint typecheck test build --force` → **36/36 tasks green** across all 9 packages/apps.
- Ran unit tests directly: **58/58 passed, 13/13 suites** — exact match to the batch's own count.
- **Independent integration-test run against a freshly-created, isolated Postgres** (own container, not reused from any prior batch): `db:migrate` → real success → `pnpm run test:integration` → **32/32 passed, 3/3 suites** (`tenant-isolation`, `crud`, `bot-versions-validation`) — exact match.
- Re-ran `db:generate` on the clean tree post-migration: real `"No schema changes, nothing to migrate 😴"` — Success Criterion "no pending diff" reconfirmed independently.
- Verification container torn down; no leftover Docker state anywhere on the host.

**All 79 tasks, all 9 phases, all of proposal.md's Success Criteria are independently reconfirmed — not just self-reported.** `domain-persistence` is genuinely, functionally complete: a real Organization→Project→Bot→BotVersion domain with real migrations, real JWT auth with tenant isolation, real org-scoped CRUD, real Docker/CI wiring, and 90 real passing tests (58 unit + 32 integration) proving all of it. Ready for `sdd-verify` then `sdd-archive`.

## Post-Verify Fix: `boot-without-migrate.int-spec.ts` (closes sdd-verify's WARNING-1)

`sdd-verify`'s independent pass (see `verify-report.md`) found: "Boot does not alter schema" (persistence-migrations) had been manually re-confirmed across all 5 apply batches and the verify pass itself, but never encoded as a committed, automated regression test — a future change silently adding an auto-migrate call to `main.ts`/`AppModule` would have nothing catching the regression.

**Fix**: added `apps/control-plane-api/test/integration/boot-without-migrate.int-spec.ts`. Runs against its OWN throwaway database (created via `CREATE DATABASE` against the same Postgres server the shared integration DB lives on, dropped in `afterAll`) — not the shared integration database every other `*.int-spec.ts` uses, since asserting "no tables" against an already-migrated-and-seeded DB would be meaningless. Temporarily overrides `process.env.DATABASE_URL` to point `AppModule`'s real `DatabaseModule` at the throwaway DB, boots the full app via `Test.createTestingModule`, asserts `app.init()` doesn't throw, then queries `information_schema.tables` directly and asserts zero rows.

**Verified**: ran in isolation (1/1 passed) and as part of the full `pnpm run test:integration` suite (4/4 suites, **33/33 tests** — up from 32, the new test included, nothing else broken) against a freshly-created Postgres container created for this fix. Container torn down after.

`domain-persistence`'s WARNING-1 from `sdd-verify` is now closed. WARNING-2 (no `.git` yet) remains an environment fact outside this change's code to fix, unchanged from the verify report's own assessment.
