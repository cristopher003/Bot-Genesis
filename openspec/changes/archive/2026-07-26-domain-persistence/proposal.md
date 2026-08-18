# Proposal: domain-persistence (Épica 2 — dominio y persistencia)

## Intent

`control-plane-api` has `ConfigModule` + `HealthModule` and nothing else: zero ORM, zero entities, zero migrations, and `DATABASE_URL` is wired in `docker-compose.yml` but never consumed. Nothing in the product can be saved. This change gives the platform its first real state: the Organization → Project → Bot → BotVersion hierarchy, migrations, authenticated CRUD, and a real-Postgres test tier. It unblocks Épica 4 (studio needs somewhere to persist a canvas) and Épica 5 (runtime needs to fetch a flow by `flowId`/`version` — today `runtime-api/app/api/run.py` says so in a comment).

## Scope

### In Scope

- **Drizzle ORM** (`drizzle-orm` + `pg` + `drizzle-kit`): TS schema in `src/database/schema/`, `DatabaseModule` exposing a typed client via a `DRIZZLE` provider token built from `ConfigService.get('DATABASE_URL')` (never raw `process.env`).
- **Explicit migrations**: `drizzle-kit generate` → SQL **committed** to `apps/control-plane-api/drizzle/`, applied by a `db:migrate` script. **No auto-migrate on boot.**
- **Schema**: `organizations`, `projects`, `bots`, `bot_versions`, `users`. Strict 1:N at every level (PRD flow is "crear proyecto → crear bot"; no evidence for multi-org projects or project-less bots). UUID PKs, `created_at`/`updated_at`, `unique(bot_id, version)`, FK `on delete cascade`.
- **`bot_versions` JSONB**: `canvas` + `flow_ir` columns typed as flow-schema's `Canvas`/`FlowIr`, gated at write time by the **existing** `validateCanvas`/`validateFlowIr` from `@bot-genesis/flow-schema` → `400` on invalid, fail-closed before persist. Plus `version` (semver) and `schema_version`.
- **Basic auth** (`@nestjs/jwt` + `@nestjs/passport` + `passport-jwt`): stateless JWT bearer tokens, argon2id password hashing via `@node-rs/argon2` (prebuilt — no node-gyp in the Docker build). `POST /auth/register` bootstraps Organization + owner User; `POST /auth/login` returns an access token. Global `JwtAuthGuard` (`APP_GUARD`) + `@Public()` opt-out for `/health` and `/auth/*` — fail-closed by default. JWT carries `sub` + `organizationId`; **every** query is org-scoped, so authorization is tenant isolation, not just authentication.
- **CRUD REST**, list endpoints paginated via `shared-types`' `PageRequest`/`PageResult`/`toPageResult`:

  | Entity | Verbs | Reasoning |
  |---|---|---|
  | Organization | get, update | Created by registration bootstrap; `DELETE` would cascade away the caller's own account with no soft-delete/recovery story — deferred. Single-org-per-user makes `list` meaningless. |
  | Project | list, get, create, update, delete | Full CRUD, org-scoped. |
  | Bot | list, get, create, update, delete | Full CRUD, project-scoped. |
  | BotVersion | list, get, create | **Immutable** — a published version is what a deployed runtime executes; mutating it silently changes running behavior. Iteration = create a new version. |

- **DTO placement (resolves exploration Q3)**: **reject** a new `packages/shared-domain`. Wire-shape DTOs go in `packages/shared-types/src/domain/` — TS-only, hand-written, no `schemas/`, no Python side — mirroring the `pagination.ts` precedent exactly (design.md blesses un-codegen'd TS-only types in `src/`). A new 10th package buys nothing over a subfolder. NestJS `class-validator` request classes stay local in `src/<module>/dto/` and `implement` the shared interfaces. Drizzle `$inferSelect` types **never** cross the package boundary (that would couple `studio-web` to the ORM) — explicit entity→DTO mappers instead.
- **CI (resolves exploration Q4)**: `pgvector/pgvector:pg17` service on the `node` job (matching compose), then `db:migrate` → `turbo run test:integration`.
- **Testing**: `@nestjs/testing` + mocked repositories for unit tests (`*.spec.ts`, no DB); real-Postgres integration tier (`*.int-spec.ts`, new `test:integration` script + turbo task). No sqlite/in-memory substitute — wrong dialect for ADR-0007.

### Out of Scope

- Visual canvas/studio UI (Épica 4); Flow IR execution engine — `packages/flow-executor` stays a stub (Épica 5); export/import (Épica 6).
- **OAuth/SSO/social login, refresh-token rotation, password reset, email verification, RBAC/roles.** "Autenticación básica" here means exactly **email + password → JWT**.
- Multi-org membership (no join table — `users.organization_id` is a plain FK), soft deletes, audit log, version publish/draft lifecycle, pgvector columns and RAG (ADR-0007's future need informs the ORM choice only).
- Fixing stale `openspec/config.yaml` (flagged by exploration; separate change).

## Capabilities

`openspec/specs/` is currently empty — all four are new.

### New Capabilities
- `domain-model`: entity hierarchy, invariants, uniqueness, cascade rules, immutability of `BotVersion`.
- `persistence-migrations`: Drizzle schema-as-code, generated+committed SQL, explicit non-boot migration workflow.
- `control-plane-crud`: REST endpoints, pagination contract, JSONB flow-schema validation at write time, error semantics.
- `basic-auth`: registration/login, password hashing, JWT issuance/verification, global guard + `@Public()`, org-scoped tenant isolation.

### Modified Capabilities
None.

## Approach

Mirror the existing `health/` module shape for all six new feature modules (controller → service → repository, constructor injection, no `@Inject()` property injection, `.js` ESM import specifiers, ≥2 dirs deep). Drizzle over TypeORM because it is native-ESM (this repo is NodeNext everywhere), has a first-class pgvector story for ADR-0007's RAG path, and its "schema as TS code" model matches the codebase's existing code-as-source-of-truth philosophy. Migration SQL **is** committed — unlike codegen output, which is gitignored because Turborepo can regenerate it from a content hash; migrations are append-only history, not derivable, so caching semantics do not apply. Global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })` in `main.ts`. Per ADR-0009 discipline, `password_hash` and `JWT_SECRET` never appear in any response DTO or log.

## Affected Areas

| Area | Impact | Description |
|---|---|---|
| `apps/control-plane-api/package.json` | Modified | +drizzle-orm, pg, drizzle-kit, @nestjs/jwt, @nestjs/passport, passport-jwt, @node-rs/argon2, class-validator, class-transformer; +`db:generate`, `db:migrate`, `test:integration` scripts |
| `apps/control-plane-api/drizzle.config.ts` | New | drizzle-kit config (schema glob, out dir, dialect) |
| `apps/control-plane-api/drizzle/**` | New | Generated SQL migrations + `meta/` — committed |
| `apps/control-plane-api/src/database/` | New | `DatabaseModule`, `DRIZZLE` token, `schema/*.ts` (5 tables), `migrate.ts` runner |
| `apps/control-plane-api/src/auth/` | New | Module, controller, service, `jwt.strategy.ts`, `jwt-auth.guard.ts`, `public.decorator.ts`, `current-user.decorator.ts`, dto/ |
| `apps/control-plane-api/src/{organizations,projects,bots,bot-versions}/` | New | 4 feature modules (controller/service/repository/dto), mirroring `health/` |
| `apps/control-plane-api/src/app.module.ts` | Modified | Import DatabaseModule + AuthModule + 4 feature modules; register `APP_GUARD` |
| `apps/control-plane-api/src/main.ts` | Modified | Global `ValidationPipe` |
| `apps/control-plane-api/src/health/health.controller.ts` | Modified | `@Public()` so the guard doesn't break the healthcheck |
| `apps/control-plane-api/jest` config (`package.json`) | Modified | Split `*.spec.ts` (unit) vs `*.int-spec.ts` (integration) |
| `apps/control-plane-api/.env.example` | New | `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN` (no real secrets) |
| `apps/control-plane-api/Dockerfile` | Modified | Ensure `dist/database/migrate.js` ships; document the migrate entrypoint (still not run on boot) |
| `packages/shared-types/src/domain/`, `src/index.ts` | New / Modified | TS-only entity DTOs + re-export |
| `packages/flow-schema` | Unchanged | Consumed as-is (`validateCanvas`/`validateFlowIr`) — do not touch |
| `turbo.json` | Modified | Add `test:integration` task (`dependsOn: ["^build"]`, uncached) |
| `.github/workflows/ci.yml` | Modified | Postgres service + `db:migrate` + `test:integration` on the `node` job |
| `docker-compose.yml` | Modified | Add `JWT_SECRET`/`JWT_EXPIRES_IN` dev defaults to `control-plane-api` |

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Immutable `BotVersion` fights studio draft iteration (Épica 4) | High | Immutability is the safe default; a later `status` (draft/published) column can relax it without a destructive migration. Flag for Épica 4 design. |
| Drizzle's NestJS integration is community, not official | Med | Only a custom provider + token is needed — no third-party Nest module dependency to rot. |
| CI Postgres flakiness / migrations not applied before integration tests | Med | Service `health-cmd pg_isready` + explicit `db:migrate` step ordered before `test:integration`. |
| `@node-rs/argon2` lacks a prebuilt target for the Docker base image | Low | Verify in design phase; fall back to `bcrypt` if musl/glibc mismatch. |
| Hard-cascade deletes destroy data with no recovery | Med | Documented; soft-delete explicitly deferred. Delete endpoints require the org-scoped guard. |
| Auth scope creep (RBAC, refresh tokens, SSO) | Med | Enumerated as explicit exclusions above. |
| `openspec/config.yaml` is stale (`strict_tdd: false`, no test runner) | High | Do not trust it downstream; trust the real scaffold (`sdd-init` cache) instead. |

## Rollback Plan

1. **Code**: revert the change's commits. `control-plane-api` returns to `ConfigModule` + `HealthModule`; nothing else in the monorepo depends on the new modules (`studio-web` is still a stub, `runtime-api`/`standalone-runtime` never touch Postgres).
2. **Database**: for each generated migration, `drizzle-kit` produces a forward SQL file; write the paired `DROP`-based down-SQL for the five new tables (or drop the dev volume: `docker compose down -v`). No pre-existing tables and no production data exist yet, so a full schema drop is safe at this stage — this is the last change where that is true.
3. **CI**: removing the `services:` block and the two added steps restores the previous `node` job exactly; the `python` job is untouched.
4. **Partial rollback**: auth is isolated in `src/auth/` + one `APP_GUARD` line + the `users` table. It can be reverted independently of the CRUD/persistence work if the auth mechanism needs a redesign.

## Dependencies

- ADR-0005 (NestJS), ADR-0007 (PostgreSQL + pgvector), ADR-0009 (secrets discipline).
- Existing `@bot-genesis/flow-schema` (`validateCanvas`/`validateFlowIr`) and `@bot-genesis/shared-types` (`PageRequest`/`PageResult`).
- Docker/Compose locally; GitHub Actions service containers in CI.

## Success Criteria

- [ ] `pnpm --filter @bot-genesis/control-plane-api db:migrate` creates all 5 tables against a clean `pgvector/pgvector:pg17`.
- [ ] Migration SQL is committed and `drizzle-kit generate` produces no pending diff on a clean tree.
- [ ] `POST /auth/register` → `POST /auth/login` → token successfully calls every CRUD endpoint; the same endpoints return `401` without a token.
- [ ] A token from org A **cannot** read, update, or delete any resource of org B (integration-tested).
- [ ] `POST /bots/:id/versions` rejects a canvas/flow-ir failing `validateCanvas`/`validateFlowIr` with `400` and persists nothing.
- [ ] `BotVersion` exposes no update/delete route; `unique(bot_id, version)` is enforced by the DB.
- [ ] List endpoints return `PageResult<T>` from `@bot-genesis/shared-types`.
- [ ] No response body or log line ever contains `password_hash`.
- [ ] `turbo run lint typecheck test build` green; CI `node` job green with the Postgres service and both test tiers.
