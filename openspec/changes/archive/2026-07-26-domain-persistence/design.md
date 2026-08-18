# Design: domain-persistence (Épica 2 — dominio y persistencia)

## Technical Approach

Four layers, added strictly on top of the existing `ConfigModule` + `HealthModule` skeleton, with **no new architectural pattern invented** — every feature module is a literal copy of `src/health/`'s shape (controller → service → repository, constructor injection, `.js` ESM specifiers, ≥2 directories deep, `ConfigService` never raw `process.env`):

1. **`src/database/`** — Drizzle schema-as-TS-code, a `pg.Pool` built from `ConfigService.get('DATABASE_URL')`, exposed through one explicitly-imported `DRIZZLE` provider token (deliberately **not** `@Global()`), plus a standalone `migrate.ts` runner that boots a Nest *application context* (not an HTTP server) so it reads config through the exact same `ConfigService` path the app does.
2. **`src/auth/`** — `JwtModule.registerAsync` + `passport-jwt` strategy + a reflector-aware `JwtAuthGuard` registered as `APP_GUARD` (fail-closed) with a `@Public()` opt-out, and a `@CurrentUser()` param decorator that is the *only* sanctioned source of `organizationId`.
3. **`src/{organizations,projects,bots,bot-versions}/`** — four CRUD modules whose repositories take `organizationId` as their **mandatory first parameter**. Tenant isolation is therefore a *type-checked* obligation, not a convention someone can forget; a repository method that does not accept an org id does not exist.
4. **Contract boundary** — Drizzle `$inferSelect` row types are confined to `src/database/schema/**` and `*.repository.ts`. Repositories return hand-written wire DTOs from `@bot-genesis/shared-types/domain`, so nothing outside the repository layer can accidentally serialize a `password_hash` or couple `studio-web` to the ORM.

The two load-bearing decisions this change resolves are **(a) where tenant isolation is enforced** (normalized join-scoped queries in the repository layer, not Postgres RLS, not a denormalized `organization_id` on every table) and **(b) how the DB schema relates to the repo's existing JSON-Schema-as-source-of-truth pattern** — it deliberately does **not** participate in it. Per the exploration's key finding, the JSON-Schema pattern exists for the Node↔Python boundary; Postgres is control-plane-only (`runtime-api` and `standalone-runtime` have zero DB clients, confirmed in `pyproject.toml`). The single point where the two worlds touch is `bot_versions.canvas`/`bot_versions.flow_ir`, which are JSONB columns *typed* by flow-schema's generated `Canvas`/`FlowIr` and *gated* by its Ajv validators at write time.

## Architecture Decisions

### Decision: Tenant isolation enforced by org-scoped repository queries (ADR-worthy)

| Option | Tradeoff | Verdict |
|--------|----------|---------|
| Postgres Row-Level Security + `SET LOCAL app.current_org` per request | Strongest guarantee (the DB itself refuses), but the session variable must be set on *every checkout* from `pg.Pool` — a single missed `SET LOCAL` silently leaks or silently returns nothing; requires hand-written `CREATE POLICY` SQL, which directly contradicts persistence-migrations' "no hand-written SQL DDL" requirement (drizzle-kit cannot generate policies for us at this version) | Rejected (for now) |
| Denormalize `organization_id` onto `bots` and `bot_versions` | Every scope check becomes a single-column `eq()`, no joins — but tenancy then has 3 sources of truth that can drift, and a wrong `organization_id` on a bot is undetectable by the FK graph | Rejected |
| A NestJS interceptor / `AsyncLocalStorage` ambient "current org" auto-applied to queries | Invisible magic; contradicts this repo's explicit-wiring stance (`ConfigService` over `process.env`, no `@Global()` DB module); an ambient value that fails open is worse than no abstraction | Rejected |
| **`organizationId` as the mandatory first parameter of every repository method, applied as a normalized `EXISTS`/join predicate inside the same SQL statement** | 1–2 extra joins for `bots`/`bot_versions`; the discipline is a code-review obligation | **Chosen** |

**Rationale**: the hierarchy is strict 1:N, so the join path from any row to its `organizations.id` is unambiguous and at most 2 joins deep. Making `organizationId` a *positional required argument* means the compiler rejects an unscoped call — this is the cheapest enforcement mechanism that a reviewer can verify by reading one signature. Crucially the scope predicate lives **in the same statement** as the read/update/delete, so there is no time-of-check/time-of-use gap. RLS remains the defense-in-depth upgrade path and should be reconsidered the moment a second write path to Postgres appears (e.g. if Épica 5's runtime ever reads flows directly instead of over HTTP). **This decision is ADR-worthy — note it for the deferred `formalize-initial-adrs` change.**

### Decision: Drizzle over TypeORM/Prisma (confirms the proposal; recorded here for the ADR)

| Option | Tradeoff | Verdict |
|--------|----------|---------|
| TypeORM (`@nestjs/typeorm`) | Official Nest integration; but decorator entities are a *second* source of truth beside the TS types, no first-class `vector` column for ADR-0007's RAG path, and a rough ESM/NodeNext history — this app is `module: NodeNext` and consumes ESM-only workspace packages | Rejected |
| Prisma | Best migration DX; but its generated client is a third artifact, `vector` needs `Unsupported()` + `$queryRaw`, and the Nest integration is community anyway — so it loses TypeORM's only real advantage while keeping the drawbacks | Rejected |
| Kysely | Excellent types, but no migration generation — hand-written migrations contradict persistence-migrations' "schema edits originate in TS" | Rejected |
| **Drizzle (`drizzle-orm` + `drizzle-kit` + `pg`)** | Community Nest integration — but "integration" here is *one custom provider*, so there is no third-party Nest module to rot | **Chosen** |

**Rationale**: native ESM matches NodeNext everywhere in this repo; the schema *is* TS (one source of truth, `$inferSelect` derives the row type); `drizzle-kit generate` produces plain committed SQL rather than an opaque state file; and `vector` columns arrive without an escape hatch when ADR-0007's RAG work lands. **ADR-worthy** (ORM selection is a long-lived, expensive-to-reverse choice).

### Decision: Migration SQL is committed; codegen output is not (no contradiction)

`.gitignore` currently excludes `**/src/generated/` and `**/python/**/generated/` because Turborepo can regenerate those deterministically from a schema content hash. Migrations are **append-only history**, not a pure function of current inputs — the same final schema is reachable by infinitely many migration sequences, and the sequence is what a deployed database has already applied. Caching semantics therefore do not apply. `apps/control-plane-api/drizzle/**` is committed.

> **Gotcha to avoid during apply**: do **not** put generated migrations anywhere under a `src/generated/` path. The existing `**/src/generated/` gitignore rule is a glob, and it would silently swallow them. `drizzle/` at the app root is outside every current ignore pattern (`dist/` is ignored, `drizzle/` is not) — verified against the real `.gitignore`.

### Decision: `db:migrate` runs our own `migrate.ts`, not `drizzle-kit migrate`

| Option | Tradeoff | Verdict |
|--------|----------|---------|
| `drizzle-kit migrate` | Zero code — but requires `drizzle-kit` (a devDependency) **and** `drizzle.config.ts` **and** a TS loader inside any image that needs to migrate. The production `runner` stage installs with `--prod`, so `drizzle-kit` is absent by design | Rejected |
| Auto-migrate in `main.ts` bootstrap | Explicitly forbidden by persistence-migrations ("Boot does not alter schema"); also races when >1 replica boots | Rejected |
| **`src/database/migrate.ts`, run from source in dev/CI and from `dist/` in the image** | Two scripts instead of one | **Chosen** |

**Rationale**: `drizzle-orm/node-postgres/migrator` is a *runtime* dependency (already needed), so the compiled runner works in a `--prod` image with nothing extra but the `drizzle/` SQL folder. It also lets the runner reuse `DatabaseModule` — meaning migration and application share exactly one connection-construction code path and one `ConfigService` read.

### Decision: `updated_at` maintained by Drizzle's `$onUpdate`, not a Postgres trigger

persistence-migrations forbids hand-written DDL, and `drizzle-kit generate` does not emit `CREATE TRIGGER`/`CREATE FUNCTION`. So `created_at`/`updated_at` get DB-side `DEFAULT now()` (satisfying domain-model's "populated automatically" on insert), and `updated_at` is additionally refreshed by `.$onUpdate(() => new Date())` at the ORM layer. **Documented consequence**: a hand-written `UPDATE` executed outside Drizzle will not bump `updated_at`. Acceptable — there is no such path in this change, and a trigger can be added later as a deliberate, reviewed raw-SQL migration.

### Decision: `users.email` is globally unique, and there is no `role` column

Login (`POST /auth/login`) takes email + password and nothing else — no organization selector. For the credential to resolve to exactly one user, `email` must be unique **globally**, not per-organization. Consequence: one human cannot own two organizations under the same email address. Accepted and documented; revisit when invites / multi-org membership arrive (both explicitly out of scope).

Case-insensitivity is achieved by normalizing to lowercase at the DTO boundary (`@Transform`) so register and login share one choke point. Rejected: the `citext` extension and a `lower(email)` functional unique index — both require DDL that drizzle-kit does not reliably generate at this version.

basic-auth calls the bootstrap user an "owner". That is **descriptive of the bootstrap, not a persisted authority** — RBAC/roles are an explicit out-of-scope item, so **no `role` column is added**. Adding one "just in case" would be the first inch of the exact scope creep the proposal enumerated as a risk.

### Decision: `bot_versions.schema_version` is derived from the payload, not accepted from the client

The create DTO accepts `version`, `canvas`, `flowIr`. `schema_version` is read from the *already-Ajv-validated* `canvas.schemaVersion` (a `const: "2026-01"` in the schema, so it cannot disagree with `flowIr.schemaVersion`). Accepting it as a fourth client-supplied field would create a value that can contradict the payload it describes. Additionally, `version` MUST equal `flowIr.version` (the IR schema carries its own semver `version` field) — mismatch is a `400`, because the runtime will later fetch by `flowId`/`version` and a column that disagrees with the executable payload is a live production hazard.

### Decision: `@bot-genesis/shared-types` gains a dependency on `@bot-genesis/flow-schema`

`BotVersion`'s wire DTO needs `canvas: Canvas` / `flowIr: FlowIr`. This makes `shared-types` the first `packages/*` member to depend on another. It is **acyclic** (`flow-schema` depends on nothing in-repo), it is **type-only** (`import type`, zero runtime code emitted), and both existing TS consumers (`control-plane-api`, `studio-web`) already depend on `flow-schema` directly. It does **not** violate scaffold-monorepo's Architecture Decisions Changelog #2, which constrains cross-package **JSON Schema `$ref`s** (a codegen limitation), not TS type imports. The alternative — typing the payload as `unknown` — would force `studio-web` to re-assert the shape by hand, which is precisely the drift the flow-schema package exists to prevent.

## Component Map

```text
apps/control-plane-api/
├── drizzle.config.ts                    # NEW — drizzle-kit config (app root, not in src/)
├── drizzle/                             # NEW — COMMITTED generated SQL
│   ├── 0000_<slug>.sql
│   └── meta/{_journal.json,0000_snapshot.json}
├── .env.example                          # NEW — DATABASE_URL, JWT_SECRET, JWT_EXPIRES_IN
├── jest.config.base.mjs                  # NEW — shared Jest/ESM settings
├── jest.config.mjs                       # NEW — unit tier (*.spec.ts, ignores *.int-spec.ts)
├── jest.integration.config.mjs           # NEW — integration tier (*.int-spec.ts, runInBand)
├── src/
│   ├── main.ts                           # MOD — global ValidationPipe
│   ├── app.module.ts                     # MOD — imports 6 modules + APP_GUARD
│   ├── database/
│   │   ├── database.module.ts            # NEW — PG_POOL + DRIZZLE providers, OnModuleDestroy
│   │   ├── drizzle.constants.ts          # NEW — DRIZZLE / PG_POOL tokens + DrizzleClient type
│   │   ├── migrate.ts                    # NEW — standalone runner (app context, no HTTP)
│   │   └── schema/
│   │       ├── organizations.ts          # NEW
│   │       ├── users.ts                  # NEW
│   │       ├── projects.ts               # NEW
│   │       ├── bots.ts                   # NEW
│   │       ├── bot-versions.ts           # NEW
│   │       └── index.ts                  # NEW — barrel; drizzle-kit's schema entry
│   ├── auth/
│   │   ├── auth.module.ts                # NEW — JwtModule.registerAsync
│   │   ├── auth.controller.ts            # NEW — @Public() register/login
│   │   ├── auth.service.ts               # NEW — argon2id hash/verify + JWT sign
│   │   ├── users.repository.ts           # NEW — the ONLY place password_hash is read
│   │   ├── jwt.strategy.ts               # NEW
│   │   ├── jwt-auth.guard.ts             # NEW — reflector-aware @Public() override
│   │   ├── public.decorator.ts           # NEW — SetMetadata, no DI
│   │   ├── current-user.decorator.ts     # NEW — createParamDecorator
│   │   ├── auth.types.ts                 # NEW — JwtPayload, AuthenticatedUser
│   │   └── dto/{register.dto.ts,login.dto.ts}
│   ├── organizations/                    # NEW — controller/service/repository/mapper
│   ├── projects/                         # NEW — + dto/
│   ├── bots/                             # NEW — + dto/
│   ├── bot-versions/                     # NEW — + dto/
│   ├── common/dto/page-query.dto.ts      # NEW — PageRequest as a validated query DTO
│   └── health/health.controller.ts       # MOD — @Public()
└── test/
    ├── jest.setup.ts                     # NEW — env defaults for the unit tier
    ├── app.module.spec.ts                # MOD — still passes (see Testing Strategy)
    └── integration/
        ├── harness.ts                    # NEW — boot app + truncate + register/login helpers
        ├── tenant-isolation.int-spec.ts   # NEW
        ├── crud.int-spec.ts              # NEW
        └── bot-versions-validation.int-spec.ts  # NEW

packages/shared-types/src/domain/         # NEW — hand-written, TS-only wire DTOs
├── organization.ts  project.ts  bot.ts  bot-version.ts  user.ts  auth.ts  index.ts
```

## 1. Drizzle Schema

`src/database/schema/organizations.ts`:

```ts
import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Root of the tenancy hierarchy. Created only by the `POST /auth/register`
 * bootstrap — there is deliberately no create/delete route (see
 * specs/control-plane-crud). `id` defaults to `gen_random_uuid()`, which is
 * built into Postgres core since 13 — pgvector/pgvector:pg17 has it, so NO
 * `CREATE EXTENSION pgcrypto` is required anywhere in this change.
 */
export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type OrganizationRow = typeof organizations.$inferSelect;
export type NewOrganizationRow = typeof organizations.$inferInsert;
```

`src/database/schema/users.ts`:

```ts
import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { organizations } from "./organizations.js";

/**
 * `email` is UNIQUE GLOBALLY (not per-org): `POST /auth/login` has no
 * organization selector, so a credential must resolve to exactly one user.
 * Emails are lowercased at the DTO boundary (see auth/dto/*.dto.ts) — that is
 * the case-insensitivity mechanism; no `citext` extension is used because it
 * would require hand-written DDL (forbidden by specs/persistence-migrations).
 *
 * There is NO `role` column: RBAC is an explicit out-of-scope item. The
 * registration "owner" is a description of the bootstrap, not persisted
 * authority.
 */
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  email: text("email").notNull().unique(),
  // argon2id PHC string, e.g. `$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>`.
  // NEVER selected outside users.repository.ts#findCredentialsByEmail.
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
```

`src/database/schema/projects.ts`:

```ts
import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { organizations } from "./organizations.js";

export const projects = pgTable("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type ProjectRow = typeof projects.$inferSelect;
export type NewProjectRow = typeof projects.$inferInsert;
```

`src/database/schema/bots.ts`:

```ts
import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { projects } from "./projects.js";

/**
 * NOTE: no denormalized `organization_id`. Tenancy is derived through
 * `projects.organization_id` via an EXISTS predicate in the same statement —
 * see design.md "Tenant isolation enforced by org-scoped repository queries".
 */
export const bots = pgTable("bots", {
  id: uuid("id").primaryKey().defaultRandom(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type BotRow = typeof bots.$inferSelect;
export type NewBotRow = typeof bots.$inferInsert;
```

`src/database/schema/bot-versions.ts`:

```ts
import type { Canvas, FlowIr } from "@bot-genesis/flow-schema";
import { jsonb, pgTable, timestamp, unique, uuid, varchar } from "drizzle-orm/pg-core";

import { bots } from "./bots.js";

/**
 * IMMUTABLE once created (specs/domain-model): no repository update method and
 * no PATCH/DELETE route exist. `updated_at` is present only because
 * domain-model requires it on EVERY entity table — for this table it will
 * always equal `created_at`.
 *
 * `canvas`/`flow_ir` are `jsonb` typed by flow-schema's GENERATED types and
 * gated at write time by its Ajv validators (see BotVersionsService.create).
 * `schema_version` is DERIVED from the validated `canvas.schemaVersion`, never
 * client-supplied; `version` MUST equal `flow_ir.version`.
 */
export const botVersions = pgTable(
  "bot_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    botId: uuid("bot_id")
      .notNull()
      .references(() => bots.id, { onDelete: "cascade" }),
    // semver, e.g. "1.0.0" — matches flow.ir.schema.json's ^\d+\.\d+\.\d+$
    version: varchar("version", { length: 32 }).notNull(),
    // flow-schema wire-format version, e.g. "2026-01" (calendar-tagged)
    schemaVersion: varchar("schema_version", { length: 16 }).notNull(),
    canvas: jsonb("canvas").$type<Canvas>().notNull(),
    flowIr: jsonb("flow_ir").$type<FlowIr>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [unique("bot_versions_bot_id_version_unique").on(table.botId, table.version)],
);

export type BotVersionRow = typeof botVersions.$inferSelect;
export type NewBotVersionRow = typeof botVersions.$inferInsert;
```

`src/database/schema/index.ts` — the barrel `drizzle-kit` points at and the `schema` generic for `NodePgDatabase`:

```ts
export * from "./organizations.js";
export * from "./users.js";
export * from "./projects.js";
export * from "./bots.js";
export * from "./bot-versions.js";
```

**Column-type notes (all deliberate)**:

| Choice | Why |
|--------|-----|
| `timestamp(..., { withTimezone: true })` → `timestamptz` | Never store naive timestamps. `mode: "date"` gives a JS `Date` in TS; the mapper converts to ISO-8601 strings at the wire boundary. |
| `uuid().primaryKey().defaultRandom()` | Emits `DEFAULT gen_random_uuid()`. Core Postgres ≥13, so pg17 needs **no extension**. Rejected: `$defaultFn(() => crypto.randomUUID())` — app-side generation means a seed script or psql insert gets no default. |
| `text` for names/descriptions | Postgres `text` and `varchar(n)` have identical performance; arbitrary length caps belong in `class-validator`, where the error is a 400 instead of a 500. |
| `varchar(32/16)` for `version`/`schema_version` | Exception to the above: these are format-constrained tokens, and a bound documents intent. |
| `unique(...)` as a table-level constraint (not `uniqueIndex`) | domain-model says "unique constraint"; a named constraint yields a predictable `23505` violation the service can map. |
| `onDelete: "cascade"` on all four FKs | domain-model "Cascade Delete". `users → organizations` also cascades; harmless because no org-delete route exists. |

**Uniqueness deliberately NOT added**: `unique(organization_id, name)` on projects and `unique(project_id, name)` on bots. No requirement asks for it, and silently adding it would make a legitimate "two projects called Draft" a 409. Flagged as an open question rather than assumed.

## 2. `DatabaseModule` + `DRIZZLE` provider

`src/database/drizzle.constants.ts`:

```ts
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import type * as schema from "./schema/index.js";

/**
 * STRING tokens, not `Symbol()`. Under ts-jest ESM a module can be
 * instantiated more than once across test contexts, and `Symbol("DRIZZLE")`
 * from two instances are NOT equal — the DI container would then fail to
 * resolve with a confusing "Nest can't resolve dependency" error. String
 * tokens are identity-stable, greppable, and print readably in that error.
 */
export const DRIZZLE = "DRIZZLE" as const;
export const PG_POOL = "PG_POOL" as const;

/** The single typed client shape every repository injects. */
export type DrizzleClient = NodePgDatabase<typeof schema>;
```

`src/database/database.module.ts`:

```ts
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
```

Note `PG_POOL` is **not** exported — only `DRIZZLE` crosses the module boundary, so no feature module can reach the raw pool and bypass the typed client.

Injection in a repository (the one place `@Inject()` is used, because the token is not a class):

```ts
@Injectable()
export class ProjectsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleClient) {}
}
```

## 3. Migration Workflow

`apps/control-plane-api/drizzle.config.ts`:

```ts
import { defineConfig } from "drizzle-kit";

/**
 * drizzle-kit CLI config. This file is loaded by drizzle-kit's OWN bundler,
 * outside the Nest DI container — there is no `ConfigService` in scope, so the
 * raw `process.env` read below is the single sanctioned exception to this
 * repo's "ConfigService, never process.env" rule. It is also UNUSED by the
 * only command we script (`generate` performs a pure TS-schema -> SQL diff and
 * never connects); it exists solely to satisfy the config type and to make
 * ad-hoc `drizzle-kit studio` work locally.
 */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/database/schema/index.ts",
  out: "./drizzle",
  strict: true,
  verbose: true,
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://botgenesis:botgenesis@localhost:5432/botgenesis",
  },
});
```

**tsconfig wiring for this file** (real gotcha): `tsconfig.json`'s `include` is `["src/**/*.ts", "test/**/*.ts"]`, so `drizzle.config.ts` at the app root is currently type-checked by nothing. Add it to `tsconfig.json`'s `include` **and** to `tsconfig.build.json`'s `exclude`, so it is checked in development but never emitted into `dist/`. ESLint needs no change — the flat config is not type-aware, so there is no "file not in project" error.

`src/database/migrate.ts`:

```ts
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
```

> Uses Nest's `Logger`, not `console` — `eslint . --max-warnings 0` plus `no-console: ["warn", { allow: ["warn","error"] }]` makes a bare `console.log` a **build failure**. (`main.ts` needs an explicit `eslint-disable-next-line` for exactly this reason.)

`package.json` scripts (added):

```json
{
  "db:generate": "drizzle-kit generate",
  "db:migrate": "node --loader ts-node/esm src/database/migrate.ts",
  "db:migrate:dist": "node dist/database/migrate.js",
  "test:integration": "NODE_OPTIONS=--experimental-vm-modules jest --config jest.integration.config.mjs --runInBand"
}
```

`db:migrate` uses the same `--loader ts-node/esm` mechanism the existing `dev` script already proves works with NodeNext + decorators + `.js` specifiers. It is the script named in the proposal's success criteria. `db:migrate:dist` is the production/image variant.

`turbo.json` — add:

```json
"test:integration": {
  "dependsOn": ["^build"],
  "cache": false,
  "env": ["DATABASE_URL", "JWT_SECRET", "JWT_EXPIRES_IN", "NODE_ENV"]
}
```

> **Turborepo 2 gotcha, easy to miss and guaranteed to break CI**: Turbo 2's default `envMode` is **strict** — environment variables not declared in `env`/`passThroughEnv` are *filtered out of the task's environment*. Without the `env` array above, `pnpm turbo run test:integration` would run with `DATABASE_URL` undefined and fail with `getOrThrow` even though CI exported it. `db:migrate` is invoked via `pnpm --filter`, not turbo, so it is unaffected.

### Docker interaction — precise answers

| Question | Answer |
|----------|--------|
| Does the `builder` stage need `drizzle-kit`? | **No.** `builder` only runs `pnpm turbo run build --filter=…`, i.e. `tsc -p tsconfig.build.json`. Nothing in the build invokes drizzle-kit. It *is* physically present (the `deps` stage runs a full non-`--prod` install) but unused. Migration SQL is generated by a human/CI and **committed**, never generated during an image build — generating schema during `docker build` would make the image's DDL a build-time side effect, which is exactly what "committed migrations" prevents. |
| Does the `runner` stage need the `drizzle/` folder? | **Yes** — one new line. `migrate()` reads `drizzle/meta/_journal.json` plus each `.sql` file at runtime. Without it, `db:migrate:dist` throws `Can't find meta/_journal.json file`. |
| Does the `runner` stage need `drizzle-kit`? | **No.** `prod-deps` installs with `--prod`, so `drizzle-kit` (a devDependency) is correctly absent. The runner needs only `drizzle-orm` + `pg`, both `dependencies`. This is the whole reason we ship our own `migrate.ts` instead of using `drizzle-kit migrate`. |
| Is migration run on boot? | **No.** `CMD` remains `node apps/control-plane-api/dist/main.js`. Migration is a separate, deliberate invocation. |

`apps/control-plane-api/Dockerfile` diff (one added line in `runner`, plus a comment):

```dockerfile
 COPY --from=builder /repo/apps/control-plane-api/dist ./apps/control-plane-api/dist
 COPY --from=builder /repo/apps/control-plane-api/package.json ./apps/control-plane-api/package.json
+# Committed migration SQL — read at RUNTIME by dist/database/migrate.js
+# (drizzle's migrator loads meta/_journal.json + each .sql from disk).
+# Migrations are NEVER applied on boot; run them explicitly, e.g.
+#   docker compose run --rm control-plane-api \
+#     node apps/control-plane-api/dist/database/migrate.js
+COPY --from=builder /repo/apps/control-plane-api/drizzle ./apps/control-plane-api/drizzle
```

`docker-compose.yml` diff:

```yaml
   control-plane-api:
     environment:
       DATABASE_URL: "postgres://botgenesis:botgenesis@postgres:5432/botgenesis"
+      # DEV-ONLY defaults, same discipline as the postgres credentials above
+      # (ADR-0009). NEVER reuse in staging/prod — inject via secret manager.
+      JWT_SECRET: "dev-only-insecure-secret-change-me"
+      JWT_EXPIRES_IN: "1h"
```

## 4. Auth Module Design

`src/auth/auth.types.ts`:

```ts
/** Exactly the claims we sign. `sub` is the user id (RFC 7519 §4.1.2). */
export interface JwtPayload {
  sub: string;
  organizationId: string;
  iat?: number;
  exp?: number;
}

/** What `JwtStrategy#validate` puts on `request.user`. No email, no hash. */
export interface AuthenticatedUser {
  userId: string;
  organizationId: string;
}
```

`src/auth/auth.module.ts`:

```ts
@Module({
  imports: [
    DatabaseModule,
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService): JwtModuleOptions => ({
        // getOrThrow: an unset JWT_SECRET must abort boot, never silently
        // fall back to a default that would sign forgeable tokens.
        secret: configService.getOrThrow<string>("JWT_SECRET"),
        signOptions: { expiresIn: configService.get<string>("JWT_EXPIRES_IN", "1h") },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, UsersRepository, JwtStrategy],
})
export class AuthModule {}
```

`src/auth/jwt.strategy.ts`:

```ts
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";

import type { AuthenticatedUser, JwtPayload } from "./auth.types.js";

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false, // explicit: expiry IS enforced
      secretOrKey: configService.getOrThrow<string>("JWT_SECRET"),
    });
  }

  /**
   * Signature verification already happened. This narrows the payload to the
   * two fields the whole authorization model depends on — nothing else from
   * the token is ever trusted downstream.
   */
  validate(payload: JwtPayload): AuthenticatedUser {
    return { userId: payload.sub, organizationId: payload.organizationId };
  }
}
```

> Deliberate: `validate` does **not** re-read the user from the database. The token is short-lived and stateless (revocation/refresh rotation are explicit out-of-scope items); a DB round-trip per request would buy nothing without a revocation list. Documented so the omission reads as a decision, not an oversight.

`src/auth/public.decorator.ts`:

```ts
import { SetMetadata, type CustomDecorator } from "@nestjs/common";

export const IS_PUBLIC_KEY = "auth:isPublic";

/** Opt a route (or a whole controller) out of the global JwtAuthGuard. */
export const Public = (): CustomDecorator => SetMetadata(IS_PUBLIC_KEY, true);
```

`src/auth/jwt-auth.guard.ts`:

```ts
@Injectable()
export class JwtAuthGuard extends AuthGuard("jwt") {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext): boolean | Promise<boolean> | Observable<boolean> {
    // getAllAndOverride: a handler-level @Public() wins over the class level,
    // so a public controller can still hold a protected route (and vice versa).
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic === true) {
      return true;
    }
    return super.canActivate(context);
  }
}
```

`src/auth/current-user.decorator.ts`:

```ts
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser => {
    const request = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>();
    if (!request.user) {
      // Reached only if @CurrentUser() is used on a @Public() route — a
      // programming error. Fail closed rather than hand `undefined` to a
      // repository, where it would become an unscoped query.
      throw new UnauthorizedException();
    }
    return request.user;
  },
);
```

That `throw` is the failsafe for the whole isolation model: the *only* way a handler obtains an `organizationId` is this decorator, and it cannot yield `undefined`.

`src/app.module.ts` (modified):

```ts
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: [".env.local", ".env"] }),
    DatabaseModule,
    AuthModule,
    OrganizationsModule,
    ProjectsModule,
    BotsModule,
    BotVersionsModule,
    HealthModule,
  ],
  // Fail-closed by default: every route requires a valid bearer token unless
  // explicitly marked @Public(). Registered in the ROOT module because it is a
  // cross-cutting concern of the whole app, mirroring the global
  // ValidationPipe in main.ts.
  providers: [{ provide: APP_GUARD, useClass: JwtAuthGuard }],
})
export class AppModule {}
```

`src/main.ts` (modified — one added call):

```ts
app.useGlobalPipes(
  new ValidationPipe({
    whitelist: true, // strip properties with no decorator
    forbidNonWhitelisted: true, // ...and 400 if the client sent any
    transform: true, // required for @Type(() => Number) on query DTOs
  }),
);
```

`src/health/health.controller.ts` (modified): add `@Public()` above `@Controller("health")`. This imports a `SetMetadata` constant from `../auth/public.decorator.js` — a pure value import that creates **no** DI edge from `HealthModule` to `AuthModule`, so the Docker healthcheck and the existing `test/app.module.spec.ts` keep working unchanged.

### `AuthService`

```ts
// napi-rs prebuilt native binding. Named ESM imports work because napi-rs
// emits statically-analysable `module.exports.x = x` (cjs-module-lexer picks
// them up). If a future release breaks that, apply the `createRequire`
// pattern already used in packages/flow-schema/src/validators.ts.
import { Algorithm, hash, verify } from "@node-rs/argon2";

/** OWASP Password Storage Cheat Sheet, argon2id: m=19 MiB, t=2, p=1. */
const ARGON2_OPTIONS = {
  algorithm: Algorithm.Argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

/**
 * A real argon2id hash of a value nobody knows, verified against on unknown
 * emails so login costs the same whether the account exists or not — closes
 * the timing side-channel that otherwise turns /auth/login into a user
 * enumeration oracle.
 */
const DUMMY_HASH = "$argon2id$v=19$m=19456,t=2,p=1$<generated once, committed>";

@Injectable()
export class AuthService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly organizationsRepository: OrganizationsRepository,
    private readonly jwtService: JwtService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthTokenResponse> {
    const passwordHash = await hash(dto.password, ARGON2_OPTIONS);
    // One transaction: an org with no owner, or an owner with no org, are both
    // unreachable states. Unique-email violation (23505) -> 409 Conflict.
    const { user, organization } = await this.usersRepository.createOrganizationWithOwner({
      organizationName: dto.organizationName,
      email: dto.email,
      passwordHash,
    });
    return this.issueToken(user.id, organization.id);
  }

  async login(dto: LoginDto): Promise<AuthTokenResponse> {
    const credentials = await this.usersRepository.findCredentialsByEmail(dto.email);
    if (!credentials) {
      await verify(DUMMY_HASH, dto.password);
      throw new UnauthorizedException("Invalid credentials");
    }
    if (!(await verify(credentials.passwordHash, dto.password))) {
      // Same generic message for wrong-email and wrong-password: never reveal
      // which half failed.
      throw new UnauthorizedException("Invalid credentials");
    }
    return this.issueToken(credentials.id, credentials.organizationId);
  }

  private async issueToken(userId: string, organizationId: string): Promise<AuthTokenResponse> {
    const payload: JwtPayload = { sub: userId, organizationId };
    return { accessToken: await this.jwtService.signAsync(payload), tokenType: "Bearer" };
  }
}
```

The register/login responses return **only** `{ accessToken, tokenType }` — no user object, so there is structurally no place a `password_hash` could appear (basic-auth "Secrets Never Leak"). The client calls `GET /organizations/me` afterwards if it needs profile data.

### Auth DTOs

```ts
export class RegisterDto {
  // Transform runs BEFORE validation, so both register and login normalise
  // through one choke point — this is the case-insensitivity mechanism that
  // makes the plain `unique(email)` constraint correct.
  @Transform(({ value }) => (typeof value === "string" ? value.trim().toLowerCase() : value))
  @IsEmail()
  @MaxLength(320)
  email!: string;

  @IsString()
  @MinLength(12)
  // Bounded so an absurd payload can't be turned into a hashing DoS.
  @MaxLength(128)
  password!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  organizationName!: string;
}

export class LoginDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim().toLowerCase() : value))
  @IsEmail()
  email!: string;

  // NO @MinLength here: a length rule on login would leak the policy and
  // reject legacy credentials with a 400 instead of a 401.
  @IsString()
  @MaxLength(128)
  password!: string;
}
```

`AuthController` carries `@Public()` at the class level, so `/auth/register` and `/auth/login` bypass the global guard.

## 5. Feature Module Design

Route table (derived from control-plane-crud's verb table; every absent verb is absent because **no handler exists**, which is what makes the spec's "returns not-found" scenarios true for free):

| Entity | Route | Handler |
|--------|-------|---------|
| Organization | `GET /organizations/me` | get |
| | `PATCH /organizations/me` | update |
| Project | `GET /projects?page=&pageSize=` | list |
| | `POST /projects` | create |
| | `GET|PATCH|DELETE /projects/:projectId` | get/update/delete |
| Bot | `GET /bots?projectId=&page=&pageSize=` | list |
| | `POST /bots` (body carries `projectId`) | create |
| | `GET|PATCH|DELETE /bots/:botId` | get/update/delete |
| BotVersion | `GET /bots/:botId/versions?page=&pageSize=` | list |
| | `GET /bots/:botId/versions/:version` | get |
| | `POST /bots/:botId/versions` | create |

Two shape decisions here:

- **`/organizations/me`, not `/organizations/:id`.** There is exactly one organization per user, so an id in the path adds a value that must be checked against the token and adds nothing else. `me` is *structurally* incapable of cross-org access. `@Controller("organizations")` with only a `me` handler also means `GET /organizations` 404s with no code — satisfying control-plane-crud's "no list route" scenario.
- **BotVersion is addressed by its semver, `GET /bots/:botId/versions/:version`.** `unique(bot_id, version)` makes it a valid natural key, and it matches the lookup the runtime will need — `apps/runtime-api/app/api/run.py` literally comments that it needs to fetch a flow by `flowId`/`version`. A UUID-keyed `/bot-versions/:id` route would force the runtime to resolve an id it does not have.

### Layering (identical in all four modules)

```text
Controller   HTTP + DTO validation + @CurrentUser(); returns wire DTOs. No SQL, no business rules.
   ↓ (organizationId, dto)
Service      Business rules (flow-schema gating, version coherence), maps DB errors -> HTTP exceptions.
   ↓ (organizationId, …)
Repository   The ONLY place that touches `db`. Applies the org-scope predicate. Maps rows -> wire DTOs.
```

`ProjectsRepository` — the simple case, direct `organization_id`:

```ts
@Injectable()
export class ProjectsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleClient) {}

  /**
   * `organizationId` is the FIRST, REQUIRED parameter of every method in every
   * repository in this app. That is the tenant-isolation mechanism: an
   * unscoped call is a compile error, not a code-review miss.
   */
  async findMany(organizationId: string, page: PageRequest): Promise<PageResult<Project>> {
    const where = eq(projects.organizationId, organizationId);
    const [rows, [totals]] = await Promise.all([
      this.db
        .select()
        .from(projects)
        .where(where)
        .orderBy(desc(projects.createdAt))
        .limit(page.pageSize)
        .offset((page.page - 1) * page.pageSize),
      // drizzle's count() is `sql`count(*)`.mapWith(Number)`, so `total` is a
      // real number — a raw `count(*)` would serialize bigint as a STRING and
      // silently break PageResult<T>'s contract.
      this.db.select({ value: count() }).from(projects).where(where),
    ]);
    return toPageResult(rows.map(toProjectDto), page, totals?.value ?? 0);
  }

  async findOne(organizationId: string, projectId: string): Promise<Project | null> {
    const [row] = await this.db
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.organizationId, organizationId)))
      .limit(1);
    return row ? toProjectDto(row) : null;
  }

  async update(organizationId: string, projectId: string, patch: UpdateProjectDto): Promise<Project | null> {
    // Scope predicate lives INSIDE the UPDATE — no read-then-write, so no
    // TOCTOU window. 0 rows returned => not visible to this org => 404.
    const [row] = await this.db
      .update(projects)
      .set(patch)
      .where(and(eq(projects.id, projectId), eq(projects.organizationId, organizationId)))
      .returning();
    return row ? toProjectDto(row) : null;
  }

  async delete(organizationId: string, projectId: string): Promise<boolean> {
    const deleted = await this.db
      .delete(projects)
      .where(and(eq(projects.id, projectId), eq(projects.organizationId, organizationId)))
      .returning({ id: projects.id });
    return deleted.length > 0;
  }
}
```

`BotsRepository` — the cascade case. `bots` has no `organization_id`, so the scope is a correlated `EXISTS` through `projects`:

```ts
/** Reusable predicate: this bot's project belongs to this organization. */
function botInOrg(organizationId: string) {
  return exists(
    db
      .select({ one: sql`1` })
      .from(projects)
      .where(and(eq(projects.id, bots.projectId), eq(projects.organizationId, organizationId))),
  );
}

async findOne(organizationId: string, botId: string): Promise<Bot | null> {
  const [row] = await this.db
    .select()
    .from(bots)
    .where(and(eq(bots.id, botId), botInOrg(organizationId)))
    .limit(1);
  return row ? toBotDto(row) : null;
}

async update(organizationId: string, botId: string, patch: UpdateBotDto): Promise<Bot | null> {
  // EXISTS works inside UPDATE/DELETE where a JOIN would not — this is why the
  // predicate is expressed as a correlated subquery rather than innerJoin().
  const [row] = await this.db
    .update(bots)
    .set(patch)
    .where(and(eq(bots.id, botId), botInOrg(organizationId)))
    .returning();
  return row ? toBotDto(row) : null;
}
```

`create` scopes the **parent**: `POST /bots` with a `projectId` from another org must 404, so `BotsService.create` first calls `projectsRepository.findOne(organizationId, dto.projectId)` and throws `NotFoundException` on `null` — the FK alone would happily accept a foreign project.

`BotVersionsRepository` — two levels up (`bot_versions → bots → projects`):

```ts
function botVersionInOrg(organizationId: string) {
  return exists(
    db
      .select({ one: sql`1` })
      .from(bots)
      .innerJoin(projects, eq(projects.id, bots.projectId))
      .where(and(eq(bots.id, botVersions.botId), eq(projects.organizationId, organizationId))),
  );
}
```

There is **no** `update` and **no** `delete` method on `BotVersionsRepository` and no corresponding route — domain-model's immutability requirement is satisfied by absence, not by a runtime check.

### BotVersion create — flow-schema gating

```ts
@Injectable()
export class BotVersionsService {
  async create(user: AuthenticatedUser, botId: string, dto: CreateBotVersionDto): Promise<BotVersion> {
    // 1. Parent must be visible to the caller's org, else 404.
    const bot = await this.botsRepository.findOne(user.organizationId, botId);
    if (!bot) throw new NotFoundException("Bot not found");

    // 2. FAIL CLOSED before persist. The validators come from
    //    @bot-genesis/flow-schema — the same Ajv-compiled schemas the Python
    //    runtimes validate against. We do NOT reimplement any of this.
    const canvasResult = validateCanvas(dto.canvas);
    if (!canvasResult.valid) {
      throw new BadRequestException(toValidationErrorBody("canvas", canvasResult.errors));
    }
    const flowIrResult = validateFlowIr(dto.flowIr);
    if (!flowIrResult.valid) {
      throw new BadRequestException(toValidationErrorBody("flowIr", flowIrResult.errors));
    }

    // 3. Cross-field coherence. `flow_ir.version` is the semver the RUNTIME
    //    will execute; a column that disagrees with it is a production hazard.
    const canvas = canvasResult.data!;
    const flowIr = flowIrResult.data!;
    if (flowIr.version !== dto.version) {
      throw new BadRequestException({
        message: "version must equal flowIr.version",
        details: [{ field: "version", expected: flowIr.version, received: dto.version }],
      });
    }

    // 4. schema_version is DERIVED, never client-supplied.
    try {
      return await this.botVersionsRepository.create(user.organizationId, {
        botId,
        version: dto.version,
        schemaVersion: canvas.schemaVersion,
        canvas,
        flowIr,
      });
    } catch (error) {
      // unique(bot_id, version) violation -> 409, not a 500.
      if (isUniqueViolation(error)) {
        throw new ConflictException(`Version ${dto.version} already exists for this bot`);
      }
      throw error;
    }
  }
}
```

The error body preserves Ajv's **real** shape rather than flattening it to a string, so the studio can point at the offending node:

```ts
/** Ajv ErrorObject[] -> a stable 400 body. Fields are Ajv's own. */
function toValidationErrorBody(field: "canvas" | "flowIr", errors: ErrorObject[] | null) {
  return {
    message: `Invalid ${field}`,
    field,
    details: (errors ?? []).map((e) => ({
      instancePath: e.instancePath, // e.g. "/nodes/0/type"
      schemaPath: e.schemaPath,
      keyword: e.keyword, // e.g. "required", "minLength"
      message: e.message,
      params: e.params,
    })),
  };
}
```

`validateCanvas`/`validateFlowIr` return `{ valid, data, errors }` (`ValidationResult<T>` from `packages/flow-schema/src/validators.ts`) and Ajv is configured with `allErrors: true`, so `details` is the complete list, not just the first failure. **Nothing is written before both validators pass** — step 4 is the only insert.

`CreateBotVersionDto`:

```ts
export class CreateBotVersionDto {
  @Matches(/^\d+\.\d+\.\d+$/, { message: "version must be semver (x.y.z)" })
  version!: string;

  // @IsObject() only — NOT @ValidateNested(). Ajv owns the deep validation of
  // these payloads; a parallel class-validator tree would be a second,
  // drifting source of truth for the same contract. `whitelist: true` strips
  // only unknown TOP-LEVEL DTO properties, so the nested JSON passes through
  // to Ajv byte-for-byte.
  @IsObject()
  canvas!: Record<string, unknown>;

  @IsObject()
  flowIr!: Record<string, unknown>;
}
```

### Path params and pagination DTOs

```ts
export class BotVersionParamsDto {
  // LOAD-BEARING: without this, `GET /bots/not-a-uuid/versions` sends a
  // non-UUID into a `uuid` column comparison and Postgres raises
  // `22P02 invalid input syntax for type uuid` -> 500. control-plane-crud
  // requires 400 for validation failures.
  @IsUUID()
  botId!: string;

  @Matches(/^\d+\.\d+\.\d+$/)
  version!: string;
}

export class PageQueryDto implements PageRequest {
  @Type(() => Number) // needs ValidationPipe transform: true
  @IsInt()
  @Min(1)
  page: number = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100) // bounds the worst-case response; DEFAULT_PAGE_SIZE from shared-types
  pageSize: number = DEFAULT_PAGE_SIZE;
}
```

Controllers take `@Param() params: XParamsDto` (whole-object form) so the global `ValidationPipe` validates path params too, not just bodies.

## 6. DTO Placement and Mapping

`packages/shared-types/src/domain/` — hand-written, TS-only, **no** `schemas/`, **no** Python side, mirroring the `pagination.ts` precedent exactly:

```ts
// domain/organization.ts
export interface Organization {
  id: string;
  name: string;
  createdAt: string; // ISO-8601. NOT Date: this is a JSON wire shape.
  updatedAt: string;
}

// domain/project.ts
export interface Project {
  id: string;
  organizationId: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

// domain/bot.ts
export interface Bot {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

// domain/bot-version.ts
import type { Canvas, FlowIr } from "@bot-genesis/flow-schema";
export interface BotVersion {
  id: string;
  botId: string;
  version: string;
  schemaVersion: string;
  canvas: Canvas;
  flowIr: FlowIr;
  createdAt: string;
  updatedAt: string;
}

// domain/user.ts
/**
 * Named PublicUser, not User, ON PURPOSE: the name itself asserts that this
 * type can never carry `passwordHash`. There is no `User` wire type at all.
 */
export interface PublicUser {
  id: string;
  organizationId: string;
  email: string;
  createdAt: string;
}

// domain/auth.ts
export interface AuthTokenResponse {
  accessToken: string;
  tokenType: "Bearer";
}
```

`packages/shared-types/src/index.ts` adds `export * from "./domain/index.js";` next to the existing `export * from "./pagination.js";`, under the same comment block explaining why these are hand-written rather than codegen'd. `package.json` gains `"@bot-genesis/flow-schema": "workspace:*"`.

`class-validator` request DTOs stay **local** to the app in `src/<module>/dto/`, and `implement` the shared interface where the shapes line up:

```ts
// apps/control-plane-api/src/projects/dto/create-project.dto.ts
export class CreateProjectDto implements Pick<Project, "name"> {
  @IsString() @MinLength(1) @MaxLength(200) name!: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string;
}
```

`implements Pick<…>` is the compile-time link: renaming `Project.name` breaks the DTO immediately instead of at runtime in the studio.

### Mappers — the row/DTO firewall

Mapping happens **in the repository**, not the service, so `$inferSelect` types never appear in a service or controller signature (the proposal's "never cross past the repository layer"):

```ts
// apps/control-plane-api/src/projects/project.mapper.ts
import type { Project } from "@bot-genesis/shared-types";
import type { ProjectRow } from "../database/schema/index.js";

/**
 * Pure function, no DI. Two jobs: (1) drop any column not in the wire
 * contract, (2) convert Drizzle's `Date` to ISO-8601 — the wire type says
 * `string`, so an unmapped Date would make the shared interface a lie even
 * though JSON.stringify happens to produce the right output.
 */
export function toProjectDto(row: ProjectRow): Project {
  return {
    id: row.id,
    organizationId: row.organizationId,
    name: row.name,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
```

Mappers are written **field-by-field, never with spread**. `{ ...row, createdAt: … }` would silently forward any future column — which is exactly how a `passwordHash` reaches a response body.

**The one sanctioned exception** to "repositories return DTOs" is login, which genuinely needs the hash. It is a narrow, purpose-named method returning a purpose-built internal type — never a full row, never a shared DTO:

```ts
// apps/control-plane-api/src/auth/users.repository.ts

/** NOT exported from the module. NEVER returned by a controller. */
interface UserCredentials {
  id: string;
  organizationId: string;
  passwordHash: string;
}

/**
 * The ONLY query in the entire codebase that selects `password_hash`. It
 * selects three explicit columns (not `select()`), so it cannot widen.
 * Grep `passwordHash` — it should appear here, in schema/users.ts, and in
 * auth.service.ts. Nowhere else.
 */
async findCredentialsByEmail(email: string): Promise<UserCredentials | null> {
  const [row] = await this.db
    .select({ id: users.id, organizationId: users.organizationId, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  return row ?? null;
}
```

Note this method takes no `organizationId` — correctly, since it *establishes* the org scope rather than operating within one. It is the single documented exception to the first-parameter rule, and it lives in the auth module where that is auditable.

## 7. ESM/CJS Interop Register

Three of the new dependencies are CommonJS in a `module: NodeNext` app. Rather than guess, the design fixes a pattern per dependency **and** adds a test that proves it:

| Dependency | Named ESM import? | Prescribed form |
|------------|-------------------|-----------------|
| `pg` | **No** — entry is `module.exports = new PG(Client)`, opaque to cjs-module-lexer. Fails with `SyntaxError: Named export 'Pool' not found.` | `import pg from "pg"; const { Pool } = pg;` |
| `passport-jwt` | Expected yes (`module.exports = { Strategy, ExtractJwt }`) | `import { ExtractJwt, Strategy } from "passport-jwt"`; on failure, default-import + destructure |
| `@node-rs/argon2` | Expected yes (napi-rs emits `module.exports.hash = hash`) | `import { Algorithm, hash, verify } from "@node-rs/argon2"`; on failure, `createRequire` per `packages/flow-schema/src/validators.ts` |

`test/esm-interop.spec.ts` (new, unit tier, no DB) imports all three and asserts each symbol is callable — turning "does interop work?" from an assumption into a red/green signal in the first apply batch. This mirrors how `flow-schema/src/validators.ts` already documents and works around the `ajv-formats` CJS quirk instead of hoping.

**Rejected alternative**: swapping `pg` for `postgres` (postgres.js, native ESM) to sidestep the issue entirely. Drizzle supports both. Rejected because `node-postgres` is the driver drizzle's migrator docs and the wider Nest ecosystem assume, and a two-line destructure is a smaller cost than an off-the-beaten-path driver.

## 8. `@node-rs/argon2` Docker Compatibility — Resolved

The proposal flagged a prebuilt-target mismatch risk. Investigated concretely; **the risk does not materialize for this Dockerfile**, for a structural reason:

1. **Base image**: `apps/control-plane-api/Dockerfile` line 19 is `FROM node:20-slim`. That is Debian 12 "bookworm" — **glibc 2.36**, not musl. Every stage (`base`, `deps`, `builder`, `prod-deps`, `runner`) derives from it, so there is one libc for the whole build.
2. **Coverage**: `@node-rs/argon2` v2 ships prebuilt optional dependencies per platform, including `@node-rs/argon2-linux-x64-gnu` and `@node-rs/argon2-linux-arm64-gnu` (plus `-musl` variants we don't need). The napi-rs `-gnu` artifacts are cross-built against an old glibc floor (≈2.17), so bookworm's 2.36 is comfortably covered on both amd64 and arm64. The binaries link only `libc`/`libm`/`libgcc_s`, all present in `-slim`.
3. **The structural reason the risk is moot**: this Dockerfile runs `pnpm install` **inside the image** (`deps` line 29, `prod-deps` line 44). Platform resolution for optional deps therefore happens on the *target* platform by construction — there is no cross-platform copy of `node_modules` into the image and no opportunity for a host/container mismatch. Note `prod-deps` uses `--prod` but **not** `--no-optional`, so the platform package is installed. **Do not add `--no-optional`.**
4. **No toolchain needed**: prebuilt means no `node-gyp`, so `-slim` does **not** need `python3`/`make`/`g++`. This is the entire reason the proposal chose `@node-rs/argon2` and it holds.
5. **Residual risk (small, real)**: a contributor on Apple Silicon running `pnpm install --frozen-lockfile`. pnpm records *all* platform optional deps in the lockfile and skips non-matching ones by their `os`/`cpu`/`libc` fields, so frozen-lockfile installs stay valid across platforms. `supportedArchitectures` config would only be needed to install *foreign*-platform binaries, which we never do.

**Resolution: keep `@node-rs/argon2`.** Verification gate for apply Batch 1 — a real `--no-cache` image build plus:

```bash
docker run --rm --entrypoint node <image> \
  -e 'import("@node-rs/argon2").then(m => m.hash("smoke-test")).then(h => console.log(h.slice(0, 9)))'
# expect: $argon2id
```

**Correction to the proposal's stated mitigation**: if that smoke test ever fails, the fallback is **`bcryptjs`, not `bcrypt`.** `bcrypt` compiles via `node-gyp`/`prebuild-install` and would force `python3` + `build-essential` into `node:20-slim` — i.e. precisely the problem we are avoiding. `bcryptjs` is pure JavaScript with zero native artifacts and zero platform matrix, at the cost of being ~3× slower per hash (irrelevant at login rates) and bcrypt's 72-byte password truncation (already bounded by `@MaxLength(128)`, and worth a comment if adopted).

## 9. CI Wiring

`.github/workflows/ci.yml` — `node` job diff (`python` job untouched):

```yaml
 jobs:
   node:
     runs-on: ubuntu-latest
+    # Matches docker-compose.yml's image exactly: the integration tier must
+    # validate against the real dialect+extension set (ADR-0007), not sqlite.
+    services:
+      postgres:
+        image: pgvector/pgvector:pg17
+        env:
+          POSTGRES_USER: botgenesis
+          POSTGRES_PASSWORD: botgenesis
+          POSTGRES_DB: botgenesis
+        ports:
+          - 5432:5432
+        options: >-
+          --health-cmd "pg_isready -U botgenesis -d botgenesis"
+          --health-interval 5s
+          --health-timeout 5s
+          --health-retries 10
+    env:
+      # `localhost` (not `postgres`): steps run on the runner host, and the
+      # service's 5432 is published to it. Only a container-based job would
+      # use the service label as the hostname.
+      DATABASE_URL: postgres://botgenesis:botgenesis@localhost:5432/botgenesis
+      JWT_SECRET: ci-only-secret-not-for-production
+      JWT_EXPIRES_IN: 1h
     steps:
       - uses: actions/checkout@v4
       - uses: pnpm/action-setup@v4
       - uses: actions/setup-node@v4
         with:
           node-version: 20
           cache: pnpm
       - run: pnpm install --frozen-lockfile
       - run: pnpm turbo run lint typecheck test build
+
+      # MUST come after the build step above: migrate.ts runs through
+      # ts-node/esm with typechecking on, and it transitively imports
+      # `import type { Canvas } from "@bot-genesis/flow-schema"` — which needs
+      # packages/flow-schema/dist/index.d.ts to exist. `turbo run build`
+      # produced it. Reordering these two steps breaks the job.
+      - run: pnpm --filter @bot-genesis/control-plane-api db:migrate
+
+      # After migrate, obviously — the tables must exist. Reads DATABASE_URL
+      # via turbo.json's `env` declaration on this task (Turbo 2 runs in
+      # STRICT env mode and would otherwise filter it out).
+      - run: pnpm turbo run test:integration
```

Step ordering is `install → lint/typecheck/test/build → db:migrate → test:integration`, and both orderings above are load-bearing, not stylistic.

**Deliberately not added**: a `git diff --exit-code` drift check after `db:generate`. Migration SQL is committed and generated by a human, so CI has nothing to regenerate. The proposal's "no pending diff on a clean tree" criterion is a developer-workflow check verified during apply, not a CI gate — adding one would mean running `drizzle-kit generate` in CI, which is precisely the "schema is a build-time side effect" model this design rejects. (Flagged as an open question in case the team wants it later.)

## 10. Testing Strategy

`jest.config.base.mjs` (shared; lifted verbatim from the current inline `jest` block in `package.json`, which is removed):

```js
export default {
  preset: "ts-jest/presets/default-esm",
  extensionsToTreatAsEsm: [".ts"],
  moduleFileExtensions: ["js", "json", "ts"],
  rootDir: ".",
  transform: { "^.+\\.tsx?$": ["ts-jest", { useESM: true }] },
  // Strips the `.js` from NodeNext-style relative specifiers so Jest resolves
  // the .ts source. Required by every new file too.
  moduleNameMapper: { "^(\\.{1,2}/.*)\\.js$": "$1" },
  testEnvironment: "node",
  collectCoverageFrom: ["src/**/*.(t|j)s"],
  coverageDirectory: "./coverage",
};
```

`jest.config.mjs` (unit tier):

```js
import base from "./jest.config.base.mjs";

export default {
  ...base,
  testRegex: ".*\\.spec\\.ts$",
  // LOAD-BEARING: "foo.int-spec.ts" ALSO matches `.*\.spec\.ts$`, so without
  // this the unit tier would try to run the integration tier against no
  // database. Discovered by reading the existing testRegex, not by CI failing.
  testPathIgnorePatterns: ["/node_modules/", "\\.int-spec\\.ts$"],
  setupFiles: ["<rootDir>/test/jest.setup.ts"],
};
```

`test/jest.setup.ts`:

```ts
/**
 * Env provisioning for the UNIT tier only. `test/app.module.spec.ts` imports
 * the real AppModule, which now instantiates DatabaseModule
 * (getOrThrow("DATABASE_URL")) and JwtModule.registerAsync
 * (getOrThrow("JWT_SECRET")) — without these defaults that existing, passing
 * test would start failing at DI time.
 *
 * No connection is ever opened: pg.Pool is lazy, and the unit tier never
 * executes a query. Writing process.env here is the env-provisioning layer,
 * not application code, so the "ConfigService, never process.env" rule is not
 * in play.
 */
process.env.DATABASE_URL ??= "postgres://botgenesis:botgenesis@localhost:5432/botgenesis";
process.env.JWT_SECRET ??= "unit-test-secret-not-for-production";
process.env.JWT_EXPIRES_IN ??= "1h";
```

`jest.integration.config.mjs`:

```js
import base from "./jest.config.base.mjs";

export default {
  ...base,
  testRegex: ".*\\.int-spec\\.ts$",
  testTimeout: 30_000,
  // No setupFiles: the integration tier MUST get its real DATABASE_URL from
  // the environment (compose or the CI service). Defaulting it here would let
  // a misconfigured run pass against nothing.
};
```

`--runInBand` in the `test:integration` script: every suite shares one database and truncates between tests, so parallel workers would interfere. Rejected alternative: a schema-per-worker via `JEST_WORKER_ID` — real speedup, real complexity, and there are three suites.

### Unit tier — mocked `DRIZZLE`

```ts
// src/projects/projects.service.spec.ts
const projectsRepository = {
  findMany: jest.fn(),
  findOne: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
};

const moduleRef = await Test.createTestingModule({
  providers: [ProjectsService, { provide: ProjectsRepository, useValue: projectsRepository }],
}).compile();
```

Services are mocked at the **repository** boundary (a plain object per the class token) — not at `DRIZZLE`, because asserting on a fluent query-builder chain tests Drizzle, not our logic. `DRIZZLE` itself is mocked only in the repository's own specs, and even there the *behaviour* that matters (does the SQL actually filter by org?) is unprovable against a mock — which is exactly why the isolation guarantee is verified in the integration tier against real Postgres. Unit specs that carry real value here:

- `AuthService`: hash is never the plaintext; wrong password → `UnauthorizedException`; unknown email → `UnauthorizedException` and the dummy verify was awaited; response body has no `passwordHash` key.
- `JwtAuthGuard`: `@Public()` short-circuits without touching passport; absent metadata delegates to `super.canActivate`; handler metadata overrides class metadata.
- `CurrentUser`: throws when `request.user` is missing.
- `BotVersionsService`: invalid canvas → `BadRequestException` **and the repository was never called** (`expect(repo.create).not.toHaveBeenCalled()`) — that assertion, not the status code, is what proves "persists nothing".
- `version !== flowIr.version` → `BadRequestException`.
- Mappers: given a row containing an extra property, the DTO does not contain it; `Date` → ISO string.

### Integration tier — real Postgres

`test/integration/harness.ts`:

```ts
export async function createHarness(): Promise<Harness> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  // The real global pipe — otherwise the integration tier tests a different
  // app than production runs.
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  const db = app.get<DrizzleClient>(DRIZZLE);
  return { app, db, http: supertest(app.getHttpServer()) };
}

/**
 * One statement, CASCADE, RESTART IDENTITY. Truncating `organizations` alone
 * would rely on FK cascades and leave `users` behind on any future
 * denormalization — list them all explicitly.
 */
export async function truncateAll(db: DrizzleClient): Promise<void> {
  await db.execute(
    sql`TRUNCATE TABLE bot_versions, bots, projects, users, organizations RESTART IDENTITY CASCADE`,
  );
}

/** register -> login -> bearer header, i.e. the real public path. */
export async function seedOrg(h: Harness, label: string): Promise<SeededOrg>;
```

`test/integration/tenant-isolation.int-spec.ts` — the concrete cross-tenant test the proposal's success criteria demand:

```ts
describe("tenant isolation (org A token vs org B resources)", () => {
  let h: Harness;
  let orgA: SeededOrg;
  let orgB: SeededOrg;
  let projectB: Project;
  let botB: Bot;

  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(async () => {
    await h.app.close(); // -> onModuleDestroy -> pool.end(), so Jest exits
  });

  beforeEach(async () => {
    await truncateAll(h.db);
    orgA = await seedOrg(h, "a");
    orgB = await seedOrg(h, "b");
    projectB = (await h.http.post("/projects").set(orgB.auth).send({ name: "B project" }).expect(201)).body;
    botB = (
      await h.http.post("/bots").set(orgB.auth).send({ projectId: projectB.id, name: "B bot" }).expect(201)
    ).body;
  });

  it("A cannot read B's project", async () => {
    await h.http.get(`/projects/${projectB.id}`).set(orgA.auth).expect(404);
  });

  it("A's project list never contains B's project", async () => {
    const { body } = await h.http.get("/projects").set(orgA.auth).expect(200);
    expect(body.items).toEqual([]);
    // total must ALSO be org-scoped — a count(*) without the predicate would
    // leak B's cardinality while items looked correct.
    expect(body.total).toBe(0);
  });

  it("A cannot update B's project, and B's row is unchanged", async () => {
    await h.http.patch(`/projects/${projectB.id}`).set(orgA.auth).send({ name: "pwned" }).expect(404);
    const [row] = await h.db.select().from(projects).where(eq(projects.id, projectB.id));
    expect(row.name).toBe("B project"); // asserted against the DB, not the API
  });

  it("A cannot delete B's project, and the row survives", async () => {
    await h.http.delete(`/projects/${projectB.id}`).set(orgA.auth).expect(404);
    const rows = await h.db.select().from(projects).where(eq(projects.id, projectB.id));
    expect(rows).toHaveLength(1);
  });

  // The cascade path: `bots` has NO organization_id, so this is what actually
  // exercises the EXISTS-through-projects predicate.
  it("A cannot read, update or delete B's bot", async () => {
    await h.http.get(`/bots/${botB.id}`).set(orgA.auth).expect(404);
    await h.http.patch(`/bots/${botB.id}`).set(orgA.auth).send({ name: "pwned" }).expect(404);
    await h.http.delete(`/bots/${botB.id}`).set(orgA.auth).expect(404);
    const [row] = await h.db.select().from(bots).where(eq(bots.id, botB.id));
    expect(row.name).toBe("B bot");
  });

  it("A cannot attach a bot to B's project (FK alone would allow it)", async () => {
    await h.http.post("/bots").set(orgA.auth).send({ projectId: projectB.id, name: "x" }).expect(404);
  });

  // Two levels of cascade: bot_versions -> bots -> projects.
  it("A cannot read or create B's bot versions", async () => {
    await h.http.get(`/bots/${botB.id}/versions`).set(orgA.auth).expect(404);
    await h.http.post(`/bots/${botB.id}/versions`).set(orgA.auth).send(validVersionPayload()).expect(404);
  });

  it("no token at all is 401, not 404", async () => {
    await h.http.get("/projects").expect(401);
    await h.http.get(`/projects/${projectB.id}`).expect(401);
  });

  it("A's organization/me returns A's org, never B's", async () => {
    const { body } = await h.http.get("/organizations/me").set(orgA.auth).expect(200);
    expect(body.id).toBe(orgA.organizationId);
  });
});
```

Every mutation assertion checks the **database row**, not just the status code — a 404 with a successful write would otherwise pass. And 404-vs-403 is deliberate throughout: returning 403 would confirm the resource exists, which is itself a cross-tenant information leak. basic-auth's scenario specifies 404.

Remaining integration suites:

| Suite | Proves |
|-------|--------|
| `crud.int-spec.ts` | register → login → token exercises every endpoint; `PageResult<T>` shape and correct `total` across pages; `BotVersion` PATCH/DELETE 404 (no route); `GET /organizations` 404; `DELETE /organizations/me` 404; duplicate `(bot_id, version)` → 409 from the real constraint; cascade — deleting a project removes its bots *and* versions (asserted by direct `select`); non-UUID path param → 400 not 500; `/health` reachable with no token. |
| `bot-versions-validation.int-spec.ts` | invalid `canvas` → 400 with Ajv `instancePath`s **and** `select count(*) from bot_versions` is still 0; invalid `flowIr` likewise; `version ≠ flowIr.version` → 400; valid payload persists with `schema_version` derived as `"2026-01"`; the stored JSONB round-trips through `validateCanvas` as still-valid. |

Migration correctness itself is covered by the CI job: `db:migrate` against a clean `pgvector/pgvector:pg17` is a required step, so a broken migration fails the build before any test runs.

## Data Flow

Write path for the only interesting endpoint:

```text
POST /bots/:botId/versions  { version, canvas, flowIr }  Authorization: Bearer <jwt>
   │
   ├─ APP_GUARD JwtAuthGuard ── @Public()? no ─→ passport-jwt: verify sig + exp (JWT_SECRET via ConfigService)
   │        │                                        └─ JwtStrategy.validate → request.user = {userId, organizationId}
   │        └─ invalid/absent ─→ 401
   │
   ├─ ValidationPipe: BotVersionParamsDto (@IsUUID botId, semver version) + CreateBotVersionDto
   │        └─ fail ─→ 400   (a non-UUID never reaches Postgres, so never a 22P02 → 500)
   │
   ├─ Controller: @CurrentUser() → {userId, organizationId}   ← the ONLY source of organizationId
   │
   └─ BotVersionsService.create
        ├─ botsRepository.findOne(organizationId, botId)   EXISTS(projects.organization_id = $org)
        │      └─ null ─→ 404
        ├─ validateCanvas(dto.canvas)   ← Ajv, @bot-genesis/flow-schema  ─ invalid ─→ 400 + ErrorObject[]
        ├─ validateFlowIr(dto.flowIr)   ← same package                   ─ invalid ─→ 400 + ErrorObject[]
        ├─ flowIr.version === dto.version?                               ─ no ─────→ 400
        │   ══════════ NOTHING HAS TOUCHED THE DATABASE YET (fail-closed) ══════════
        └─ botVersionsRepository.create(..., schemaVersion: canvas.schemaVersion)
               ├─ 23505 unique(bot_id, version) ─→ 409
               └─ row ─→ toBotVersionDto(row) ─→ 201 BotVersion  (wire DTO, Dates as ISO strings)
```

Schema change propagation (contrast with scaffold-monorepo's codegen flow, where output is *not* committed):

```text
Dev edits src/database/schema/bots.ts
   └─ pnpm --filter @bot-genesis/control-plane-api db:generate
        └─ drizzle-kit diffs TS schema vs drizzle/meta/*_snapshot.json
             └─ writes drizzle/0001_*.sql + updates meta/_journal.json   ← git add (COMMITTED)
                  ├─ dev:     pnpm --filter … db:migrate                 (ts-node runner)
                  ├─ CI:      pnpm --filter … db:migrate                 (after turbo build)
                  └─ image:   node apps/control-plane-api/dist/database/migrate.js
```

## File Changes (grouped)

| Area | Action | Notes |
|------|--------|-------|
| `apps/control-plane-api/package.json` | Modify | +`drizzle-orm ^0.38`, `pg ^8.13`, `@nestjs/jwt ^10.2`, `@nestjs/passport ^10.0`, `passport ^0.7`, `passport-jwt ^4.0`, `@node-rs/argon2 ^2.0`, `class-validator ^0.14`, `class-transformer ^0.5`; dev +`drizzle-kit ^0.30`, `@types/pg`, `@types/passport-jwt`, `supertest ^7`, `@types/supertest`; +4 scripts; **remove** the inline `jest` block (moves to `jest.config.mjs`) |
| `apps/control-plane-api/drizzle.config.ts` | New | Sole sanctioned raw `process.env` read; add to `tsconfig.json` include + `tsconfig.build.json` exclude |
| `apps/control-plane-api/drizzle/**` | New | Generated SQL + `meta/` — **committed** (keep out of any `src/generated/` path) |
| `apps/control-plane-api/src/database/**` | New | `drizzle.constants.ts`, `database.module.ts`, `migrate.ts`, `schema/` (5 tables + barrel) |
| `apps/control-plane-api/src/auth/**` | New | Module, controller, service, `users.repository.ts`, strategy, guard, 2 decorators, `auth.types.ts`, `dto/` |
| `apps/control-plane-api/src/{organizations,projects,bots,bot-versions}/**` | New | controller + service + repository + mapper (+ `dto/` for the last three) |
| `apps/control-plane-api/src/common/dto/page-query.dto.ts` | New | Validated `PageRequest` |
| `apps/control-plane-api/src/app.module.ts` | Modify | +6 imports, +`APP_GUARD` |
| `apps/control-plane-api/src/main.ts` | Modify | +global `ValidationPipe` |
| `apps/control-plane-api/src/health/health.controller.ts` | Modify | +`@Public()` |
| `apps/control-plane-api/jest.config{,.base}.mjs`, `jest.integration.config.mjs`, `test/jest.setup.ts` | New | Two-tier split (`testPathIgnorePatterns` is load-bearing) |
| `apps/control-plane-api/test/integration/**` | New | Harness + 3 int-spec suites |
| `apps/control-plane-api/test/esm-interop.spec.ts` | New | Proves the 3 CJS interop forms |
| `apps/control-plane-api/.env.example` | New | `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN` — placeholders only (ADR-0009) |
| `apps/control-plane-api/Dockerfile` | Modify | +1 `COPY … drizzle` line in `runner`; document the migrate entrypoint |
| `apps/control-plane-api/tsconfig{,.build}.json` | Modify | `drizzle.config.ts` in/out |
| `packages/shared-types/src/domain/**`, `src/index.ts`, `package.json` | New / Modify | 6 wire-DTO files + barrel + re-export; +`@bot-genesis/flow-schema` workspace dep |
| `packages/flow-schema/**` | Unchanged | Consumed as-is |
| `turbo.json` | Modify | +`test:integration` (`dependsOn: ["^build"]`, `cache: false`, **`env` declared** for Turbo 2 strict mode) |
| `.github/workflows/ci.yml` | Modify | `node` job: `services.postgres` + job `env` + 2 ordered steps |
| `docker-compose.yml` | Modify | +`JWT_SECRET`/`JWT_EXPIRES_IN` dev defaults on `control-plane-api` |

## Migration / Rollout

Greenfield: no pre-existing tables, no production data. Migration `0000` creates all five tables in dependency order (`organizations` → `users`/`projects` → `bots` → `bot_versions`); drizzle-kit orders this from the FK graph automatically.

Rollback per the proposal: revert the commits, and either `docker compose down -v` (dev) or apply the paired `DROP TABLE … CASCADE` in reverse order. **This is the last change where a full schema drop is a safe rollback** — the next schema change must ship a real down path.

## ADR Candidates (for the deferred `formalize-initial-adrs` change)

| # | Decision | Why it is ADR-worthy |
|---|----------|----------------------|
| 1 | **Drizzle as the ORM** | Expensive to reverse (schema, migration history, and every repository); the TypeORM/Prisma tradeoff was genuine, not obvious |
| 2 | **Tenant isolation in the repository layer via normalized org-scoped predicates** — not Postgres RLS, not denormalized `organization_id`, not an ambient request context | It is the platform's entire authorization model; the RLS alternative is strictly stronger and was rejected for concrete, revisitable reasons |
| 3 | **Migrations are generated, committed, and applied only by an explicit non-boot step** | Deployment-shaped, and a direct counterpoint to scaffold-monorepo's "generated output is gitignored" — the *reason* the two differ (derivable vs. append-only history) needs recording |
| 4 | **Stateless short-lived JWT with no server-side session and no revocation list** | Security-relevant; the refresh/revocation gap is a deliberate, dated tradeoff |
| 5 | **`BotVersion` is immutable** | Shapes Épica 4's studio draft UX and Épica 5's runtime contract; the relaxation path (a `status` column) should be recorded alongside it |
| 6 | *(lower tier)* `shared-types` depends on `flow-schema` | First inter-package edge in `packages/*`; sets the precedent for whether such edges are allowed |
| 7 | *(lower tier)* `bot_versions` addressed by semver natural key rather than UUID | Becomes a public API contract the runtime will depend on |

## Open Questions

- [x] **RESOLVED (user decision)**: `projects (organization_id, name)` and `bots (project_id, name)` do NOT get a uniqueness constraint in this change. No spec requires it, and it would turn a plausible duplicate name into an unexpected 409. Revisit if Épica 4's studio UX surfaces a real need for it.
- [ ] `updated_at` on `bot_versions` is dead weight given immutability, kept only because domain-model requires the column on every entity table. Worth a spec amendment rather than a silent omission.
- [ ] Should CI gate on `db:generate` producing no diff? Deliberately not added (it would mean generating schema in CI). Cheap to add later if migration staleness is ever observed.
- [ ] `@node-rs/argon2`'s `DUMMY_HASH` constant must be generated once and committed. Confirm during apply that it is a *real* argon2id hash with the same `m`/`t`/`p` parameters — a malformed constant makes `verify` throw instead of returning `false`, converting the anti-enumeration path into a 500.
- [ ] `pgvector` columns and `CREATE EXTENSION vector` are out of scope. When ADR-0007's RAG work lands, drizzle-kit will not manage the extension — that will require the first deliberate hand-written statement in a migration file, which needs a documented exception to persistence-migrations' "no hand-written DDL" rule.
- [ ] Passport vs. a bare `JwtService.verifyAsync` guard: the proposal chose passport, so this design follows it. Revisit if `passport-jwt`'s CJS interop turns out to need `createRequire` — at that point passport costs 2 awkward deps to buy an OAuth extension path that is explicitly out of scope.
