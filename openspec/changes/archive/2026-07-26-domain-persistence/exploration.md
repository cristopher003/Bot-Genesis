# Exploration: domain-persistence (Épica 2 — dominio y persistencia)

## Current State

- `apps/control-plane-api` (NestJS, ESM/NodeNext) has only `ConfigModule` + `HealthModule`. Confirmed via `apps/control-plane-api/package.json`: **zero DB client/ORM installed** (no `@nestjs/typeorm`, `pg`, `prisma`, `drizzle-orm`, `kysely`).
- `docker-compose.yml` already wires `control-plane-api`'s `DATABASE_URL=postgres://botgenesis:botgenesis@postgres:5432/postgres` env var against `pgvector/pgvector:pg17`, but the app doesn't consume it — no config binding exists yet.
- `.github/workflows/ci.yml`'s `node` job has **no Postgres service** — just install → `turbo run lint typecheck test build`. Real-DB tests can't run in CI as-is.
- `packages/shared-types/src/pagination.ts` already has `PageRequest`/`PageResult`, TS-only, with a comment explicitly reserving them for "Épica 2 CRUD list endpoints."
- `packages/flow-schema/src/validators.ts` already exports working `validateCanvas`/`validateFlowIr`/`validateManifest` (Ajv) plus generated types `Canvas`/`FlowIr`/`Manifest` — real, usable today.
- `apps/runtime-api/app/api/run.py`'s own comment says flow retrieval by `flowId`/`version` is "Épica 2/4 scope — not implemented here." Confirmed via `apps/runtime-api/pyproject.toml`: **zero DB client dependency** in runtime-api (no psycopg/asyncpg/sqlalchemy). `standalone-runtime` never has DB access at all (export-first, ADR-0002).
- No entities/migrations/ORM exist anywhere today. `openspec/config.yaml` is stale (predates the real Jest/pytest scaffold) — flag for downstream phases, not to fix here.

## Affected Areas

- `apps/control-plane-api/src/app.module.ts` — needs a `DatabaseModule` alongside `ConfigModule`.
- `apps/control-plane-api/package.json` — needs ORM + driver + migration CLI deps.
- `apps/control-plane-api/src/{organizations,projects,bots,bot-versions}/` — new feature modules mirroring the existing `health/` pattern (constructor injection, ≥2 dirs deep).
- `apps/control-plane-api/Dockerfile` — currently only builds `dist/main.js`; no migration-run step exists.
- `.github/workflows/ci.yml` `node` job — needs a Postgres service if real-DB tests are added.
- `packages/shared-types/src/pagination.ts` — reusable as-is for list endpoints.
- `packages/flow-schema/src/validators.ts` (`validateCanvas`, `validateFlowIr`) — reuse directly for `BotVersion`'s JSONB payload validation, don't reinvent.

## Approaches — ORM/database access layer

1. **TypeORM (`@nestjs/typeorm`)** — official Nest integration, mature migration CLI, huge NestJS-CRUD precedent.
   - Pros: official support, biggest community precedent for exactly this use case.
   - Cons: no first-class pgvector column type (raw SQL/custom transformer needed later); decorator entities are a second source of truth separate from this repo's JSON-Schema pattern; ESM/NodeNext history has had rough edges.
   - Effort: Low-Medium

2. **Prisma** — best DX, mature migration diffing.
   - Pros: `prisma migrate dev` is very mature; strong typing.
   - Cons: NestJS integration is community, not official; pgvector needs `previewFeatures=["postgresqlExtensions"]` + `Unsupported("vector")` + raw `$queryRaw` — workable but clunky; generated client is a third source of truth.
   - Effort: Medium

3. **Drizzle** — native ESM-first, schema-as-TS-code, decent pgvector support via extension helpers.
   - Pros: fits this repo's NodeNext/ESM setup exactly; closest to the codebase's existing "code as source of truth" philosophy; cleaner pgvector story than TypeORM.
   - Cons: community (not official) NestJS integration; younger migration tooling than TypeORM.
   - Effort: Medium

4. **Kysely (query builder only)** — pure type-safe SQL, ESM-friendly, trivial raw-SQL pgvector escape hatch.
   - Pros: no ORM magic, full control.
   - Cons: no entity layer — hand-write migrations AND repository/mapping code; more boilerplate for 4-entity CRUD.
   - Effort: Medium-High

5. **Raw `pg` + hand-rolled query builder** — reinvents migrations/mapping/validation from scratch. Effort: High. Rejected outright — poor fit for "basic CRUD" scope.

**Key finding**: the JSON-Schema-as-canonical-source pattern (flow-schema/shared-types) does NOT need to extend to the DB schema — that pattern exists specifically for Node↔Python boundary contracts, and this CRUD is control-plane-api-only (runtime-api never touches Postgres directly, confirmed above). The DB schema can have its own ORM-native source of truth. The only real intersection: `BotVersion`'s canvas/flow-ir payload should be JSONB, gated by the EXISTING `validateCanvas`/`validateFlowIr` from `@bot-genesis/flow-schema` at write time.

## Recommendation

Drizzle ORM is the strongest technical fit (native ESM matching NodeNext everywhere else in this repo, better pgvector story relevant to ADR-0007's future RAG needs, "schema as code" philosophy closest to this codebase's style) — but TypeORM is a credible, lower-risk alternative given official NestJS support, at the cost of a weaker pgvector story deferred to raw SQL later. **This tradeoff should be decided explicitly in `sdd-propose`, not silently here.**

**Entity hierarchy**: Organization → Project → Bot → BotVersion as strict 1:N at each level (no evidence in the PRD for multi-org projects or project-less bots — PRD's user flow is "crear proyecto → crear bot"). `BotVersion` stores validated `canvas.json`/`flow.ir.json` as JSONB (typed via flow-schema's `Canvas`/`FlowIr`), plus its own `schemaVersion` and semver `version` fields.

**Migrations**: schema-diff-generated SQL, committed to git; run as an explicit separate step (compose profile or documented manual command), NOT auto-migrate-on-boot in `main.ts` — consistent with this repo's existing preference for explicit, non-magic wiring (e.g. `ConfigService` over raw `process.env`).

**CRUD scope**: Organization/Project/Bot/BotVersion CRUD only. "Autenticación básica" is ambiguous — the Épica 2 backlog itself never mentions auth (only in the coarser "Alcance del MVP"/Fase 2 prompt text) — recommend treating auth as a separate future change and flagging this explicitly to the user in `sdd-propose` rather than assuming either way.

**Testing**: `@nestjs/testing` + mocked repositories for unit tests (fits current Jest setup, no new CI infra) plus a smaller real-Postgres integration tier — this REQUIRES adding a Postgres service to CI's `node` job (currently absent). Reject an in-memory/sqlite substitute — pgvector/Postgres-specific behavior (ADR-0007) would validate against the wrong dialect.

**Shared package**: recommend a new `packages/shared-domain` (or a TS-only `domain/` subfolder in `shared-types`, mirroring the `pagination.ts` precedent) for Organization/Project/Bot/BotVersion DTOs — **TS-only, no dual-language codegen needed**, since runtime-api/standalone-runtime confirmed have no direct DB access and get flow data via HTTP calls to control-plane-api instead. This is a new-package decision that `sdd-propose` should confirm explicitly.

## Risks

- CI has no Postgres service for the `node` job — near-certain this change needs to add one.
- "Autenticación básica" scope boundary is genuinely ambiguous between Épica 2's own backlog (excludes it) and the MVP-scope/Fase-2 text (includes it) — needs explicit user decision in `sdd-propose`.
- pgvector support varies significantly by ORM choice; deferring this without acknowledging ADR-0007's RAG intent risks an expensive migration-tooling switch later.
- `openspec/config.yaml`'s cached testing/tooling context is stale relative to the real scaffold already built — don't trust it blindly downstream.

## Open Questions for sdd-propose

1. ORM choice: Drizzle (recommended, better ESM/pgvector fit) vs. TypeORM (official NestJS support, lower risk).
2. Is "autenticación básica" in scope for this change, or deferred to a separate future change?
3. Confirm the new `packages/shared-domain` (or `shared-types/domain/`) TS-only DTO package decision.
4. Confirm adding a Postgres service to CI's `node` job is in scope here.

## Status

Ready for proposal, pending the open questions above.
