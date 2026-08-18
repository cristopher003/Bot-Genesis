# Design: scaffold-monorepo (Épica 1 — fundación del repositorio)

## Technical Approach

Two parallel workspaces (pnpm + uv) orchestrated top-down by Turborepo. Every member — including the 2 Python apps and the dual-language packages — exposes a thin `package.json` so Turborepo sees one uniform task graph; Python scripts shell out to `uv run`. The load-bearing architectural decision this change resolves is the **dual TS+Pydantic contract layout**: JSON Schema is the single language-neutral source of truth, codegen is one-directional to both languages, runtime validation on both sides validates against the *same* schema JSON, and CI guards against generated-code drift.

## Architecture Decisions Changelog (post-Batch-1, independent review)

An independent architecture review (run via a fresh model with no prior context, specifically to avoid rubber-stamping decisions already committed to) surfaced 3 issues while only `packages/flow-schema` existed — cheap to fix now, expensive once copied across 5 more packages/apps. All three are applied as of this changelog entry, superseding the relevant text below:

1. **Reversed: committed-codegen + CI `git diff --exit-code` drift guard.** Originally, `src/generated/**` and `python/**/generated/**` were committed to git, with CI re-running `codegen` and diffing to catch staleness. This duplicated protection Turborepo already provides: `codegen` is now wired as a real `dependsOn` of `build`/`test`/`typecheck` in root `turbo.json` (with `schemas/**` + the codegen script declared as `inputs`), so Turborepo regenerates and content-hash-caches it automatically. Generated output is now `.gitignore`d (see root `.gitignore`) instead of committed — Phase 10's CI job no longer needs a `git diff --exit-code` step for this. Any future package mirroring `flow-schema` should NOT commit its generated output either.
2. **Scoped: no cross-schema `$ref` for this generation of packages.** `scripts/codegen.mjs`'s per-schema-invocation-then-textual-merge approach (needed because `datamodel-code-generator` forces "modular"/directory output the moment it sees cross-file `$ref`s) only works when every schema in a package is fully self-contained. `provider-contracts` and `shared-types` (Phase 4) MUST follow the same constraint — no `$ref` from one package's schema to another package's schema, and no `$ref` between schema files within the same package either. If a genuine cross-package/cross-schema reference need emerges later (e.g. a shared enum used by both `flow-schema` and `provider-contracts`), that is the trigger to redesign codegen for modular output — not something to solve speculatively now.
3. **Fixed: import-line merge bug in `genPydantic()`.** The original merge deduplicated `from pydantic import ...`/`from typing import ...` lines by exact string equality (a `Set<string>`), which does NOT merge symbol lists — 4 schemas independently emit 4 slightly-different `from pydantic import ...` lines, none combined. Fixed to merge by `(module -> Set<symbol>)` and emit one line per module. Verify this stays fixed when copying the script: after a full regen, `python/*/generated/models.py` should have exactly ONE `from pydantic import ...` line, not one per schema.

**RESOLVED (user decision)**: the Flow IR execution engine shared by `apps/runtime-api` and `apps/standalone-runtime` will live in a new dedicated shared package, `packages/flow-executor` (Python-only — both consumers are Python; no TS side needed since the studio never executes flows directly). Both apps depend on it as a normal uv-workspace path dependency, same pattern as `flow-schema`. This was NOT in the PRD's original 6-package list — it's an addition, justified because the export-first differentiator requires `runtime-api` (in-platform) and `standalone-runtime` (exported bundle) to execute identically, and a shared package is the only option of the two considered that doesn't couple the supposedly-independent `standalone-runtime` to another app's internals. Actual executor implementation is real business logic — out of scope for `scaffold-monorepo` (Épica 1) per the proposal's exclusions; this change only reserves the package as a documented stub (interface + `NotImplementedError`, no empty TODO) so Phase 8 has something real to import against. Full implementation belongs to a future Épica 5 change. See tasks.md Phase 8 for the added scaffolding task.

## Architecture Decisions

### Decision: JSON Schema is the canonical source of truth for dual contracts (ADR-worthy)

| Option | Tradeoff | Verdict |
|--------|----------|---------|
| Hand-written parallel TS + Pydantic + contract equivalence test | 3 artifacts to maintain by hand; WILL drift; test only catches divergence after the fact | Rejected |
| zod-as-source (`zod-to-json-schema`) → derive JSON Schema + Pydantic | Inverts to TS-first; privileges Node over the 2 Python consumers; couples the contract to a TS runtime lib | Rejected |
| **JSON Schema (draft 2020-12) canonical → codegen TS types (`json-schema-to-typescript`) + Pydantic v2 (`datamodel-code-generator`)** | Extra codegen step + committed generated output | **Chosen** |

**Rationale**: the contract is consumed *symmetrically* by 2 Node + 2 Python members. The source of truth MUST be language-neutral — no language should be the "primary". JSON Schema is also the artifact Épica 3 already names (`canvas.json`/`flow.ir.json`/`manifest.json` shapes) and the natural runtime-validation format on both sides (Ajv on TS, `jsonschema` on Python). **[Superseded — see Architecture Decisions Changelog #1]**: codegen output is NOT committed; Turborepo's real `codegen` → `dependsOn` wiring regenerates and caches it automatically, keyed on schema content hash — this is the sync-enforcement mechanism as `schemaVersion` evolves, replacing what would otherwise have been a committed-output + CI `git diff --exit-code` guard. **This decision is ADR-worthy — note it for the deferred `formalize-initial-adrs` change.**

### Decision: Turborepo wraps Python via thin `package.json` → `uv run`

**Choice**: each Python member carries a `package.json` whose `lint`/`test`/`build`/`dev` scripts call `uv run …`. **Alternatives**: Nx `@nxlv/python` (heavier ceremony, community plugin staleness) — rejected per exploration. **Rationale**: one `turbo run` command drives the whole polyglot graph; precedented pattern; `uv` remains authoritative for Python resolution.

### Decision: package version vs. `schemaVersion` are separate axes

**Choice**: `schemaVersion` (e.g. `"2026-01"`) is a `const` inside each JSON Schema and re-exported as `SCHEMA_VERSION` from both language packages; the npm/uv package version (Changesets semver) tracks code releases independently. **Rationale**: the wire-format contract version (calendar-tagged, bumps only on breaking data-shape changes) is orthogonal to package release cadence. Evolution path: on a breaking bump, keep both `schemas/2026-01/` and `schemas/2026-06/`, validators dispatch on the `schemaVersion` field, package MAJOR-bumps. Scaffolding ships a single flat `2026-01`.

### Decision: which packages are dual-language

| Package | Layout |
|---------|--------|
| `flow-schema`, `provider-contracts`, `shared-types` | Dual, schema-first (JSON Schema → TS + Pydantic) |
| `observability` | Dual, but NOT codegen'd — parallel language-specific wrappers around each OTel SDK (no shared schema) |
| `node-definitions`, `export-import` | TS-primary stubs now; adopt dual pattern later if they cross the boundary |

`shared-types` only codegens contracts that cross the Node↔Python boundary (under `schemas/`); TS-only UI helper types live in `src/` un-generated.

## Package Layout — `packages/flow-schema` (canonical pattern)

```text
packages/flow-schema/
├── schemas/                     # CANONICAL — JSON Schema draft 2020-12 (source of truth)
│   ├── canvas.schema.json
│   ├── flow.ir.schema.json
│   ├── manifest.schema.json
│   └── variables.schema.json
├── src/                         # TS side
│   ├── generated/types.ts       # json-schema-to-typescript output (COMMITTED)
│   ├── validators.ts            # Ajv-compiled validateFlowIr()/validateManifest()/…
│   └── index.ts                 # re-exports types + validators + raw schema JSON + SCHEMA_VERSION
├── python/flow_schema/          # Python side
│   ├── __init__.py
│   ├── generated/models.py      # datamodel-code-generator Pydantic v2 output (COMMITTED)
│   ├── validators.py            # jsonschema Draft2020Validator wrappers
│   └── schemas.py               # loads bundled schemas/*.json as package data
├── scripts/codegen.mjs          # runs BOTH generators from schemas/*.json
├── package.json                 # @bot-genesis/flow-schema; build=tsc; codegen; test=vitest
├── tsconfig.json
├── vitest.config.ts
└── pyproject.toml               # name flow-schema; hatchling; schemas/ packaged as data
```

Build output: TS → `dist/` (tsc: types + validators). Python → wheel/editable (uv) with bundled schema JSON. `provider-contracts` and `shared-types` mirror this tree exactly.

**Consumption**:
- `apps/studio-web`, `apps/control-plane-api` (TS): `import { FlowIr, validateFlowIr, SCHEMA_VERSION } from '@bot-genesis/flow-schema'` (pnpm path dep).
- `apps/runtime-api`, `apps/standalone-runtime` (Python): `from flow_schema import FlowIr, validate_flow_ir, SCHEMA_VERSION` (uv workspace path dep).

## Validation Strategy (runtime, not just types)

| Consumer | Static | Runtime |
|----------|--------|---------|
| TS apps + future canvas→IR compiler | generated `types.ts` | Ajv compiles each schema once at load; `validateFlowIr(obj)` returns typed result. Compiler validates `canvas.json` in, validates emitted `flow.ir.json` out — fail-closed before persist |
| Python runtimes | Pydantic v2 models | `jsonschema` Draft2020 gate-validation on boundary ingress; Pydantic parsing for ergonomic access/coercion inside the executor |

Both sides validate against the **same** `schemas/*.json` — no independently-authored validation logic to drift.

## Root Workspace Wiring

`pnpm-workspace.yaml`:
```yaml
packages:
  - "apps/*"
  - "packages/*"
```

`turbo.json` **[Amended — see Architecture Decisions Changelog #1: `codegen` is a real `dependsOn` of `build`/`typecheck`/`test`, with `inputs` declared so Turborepo caches it by schema content hash instead of relying on committed output]**:
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "codegen": {
      "inputs": ["schemas/**/*.json", "scripts/codegen.mjs"],
      "outputs": ["src/generated/**", "python/**/generated/**"]
    },
    "build":   { "dependsOn": ["^build", "codegen"], "outputs": ["dist/**", ".next/**", "!.next/cache/**", "**/__pycache__/**"] },
    "lint":    {},
    "typecheck": { "dependsOn": ["^build", "codegen"] },
    "test":    { "dependsOn": ["^build", "codegen"] }
  }
}
```

Root `pyproject.toml` **[Amended — `packages/flow-executor` added by the later "RESOLVED (user decision)" changelog entry]**:
```toml
[tool.uv.workspace]
members = [
  "apps/runtime-api", "apps/standalone-runtime",
  "packages/flow-schema", "packages/provider-contracts",
  "packages/shared-types", "packages/observability",
  "packages/flow-executor",
]
```

Thin Python-app `package.json` (`apps/runtime-api/package.json`) — the Turborepo bridge:
```json
{
  "name": "@bot-genesis/runtime-api",
  "private": true,
  "scripts": {
    "lint": "uv run ruff check .",
    "test": "uv run pytest",
    "build": "uv run python -m compileall src",
    "dev": "uv run uvicorn app.main:app --reload"
  }
}
```
`pnpm turbo run test` → member `test` script → `uv run pytest`. Turbo orchestrates; uv resolves.

## docker-compose.yml (4 services)

```yaml
services:
  postgres:
    image: pgvector/pgvector:pg17
    environment: { POSTGRES_USER: botgenesis, POSTGRES_PASSWORD: botgenesis, POSTGRES_DB: botgenesis }
    ports: ["5432:5432"]
    volumes: ["pgdata:/var/lib/postgresql/data"]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U botgenesis -d botgenesis"]
      interval: 5s
      timeout: 5s
      retries: 10
  control-plane-api:
    build: { context: ., dockerfile: apps/control-plane-api/Dockerfile }
    depends_on: { postgres: { condition: service_healthy } }
    environment: { DATABASE_URL: "postgres://botgenesis:botgenesis@postgres:5432/botgenesis" }
    ports: ["3001:3001"]
  runtime-api:
    build: { context: ., dockerfile: apps/runtime-api/Dockerfile }
    depends_on: { postgres: { condition: service_healthy } }
    ports: ["8000:8000"]
  studio-web:
    build: { context: ., dockerfile: apps/studio-web/Dockerfile }
    depends_on: [control-plane-api]
    ports: ["3000:3000"]
volumes: { pgdata: {} }
```
`standalone-runtime` is deliberately absent (ADR-0002 export-first). No OTel collector service (ADR-0008 = SDK instrumentation only).

## CI Pipeline — `.github/workflows/ci.yml` (two parallel jobs)

**[Amended — no `git diff --exit-code` step in either job. Codegen output is gitignored, not committed; `pnpm turbo run lint typecheck test build` implicitly runs+caches `codegen` via the `dependsOn` wiring above, so there is nothing to diff. This reflects the actual, implemented `ci.yml`.]**

```yaml
name: CI
on: { push: { branches: [main] }, pull_request: {} }
jobs:
  node:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: pnpm turbo run lint typecheck test build
  python:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v5
      - run: uv sync
      - run: uv run ruff check .
      - run: uv run ruff format --check .
      - run: uv run pytest
```

## Data Flow — schema change propagation

**[Amended — no CI drift-guard step; Turborepo's cache is the sync-enforcement mechanism]**

```text
Dev edits packages/flow-schema/schemas/flow.ir.schema.json
        │
        ├─ pnpm turbo run build (or test/typecheck — any of these trigger codegen via dependsOn)
        │     ├─ json-schema-to-typescript  → src/generated/types.ts        (turbo-cached, gitignored)
        │     └─ datamodel-code-generator    → python/flow_schema/generated/models.py  (turbo-cached, gitignored)
        │
        ├─ CI node job:   pnpm turbo run lint typecheck test build   (codegen runs implicitly, cached by schema content hash)
        ├─ CI python job: uv sync && uv run pytest                  (imports the freshly-generated models directly)
        ▼
TS consumers (studio-web, control-plane-api)  ← @bot-genesis/flow-schema (new types + Ajv)
Python consumers (runtime-api, standalone-runtime) ← flow_schema (new models + jsonschema)
```
One schema edit, one `codegen`, both languages update in lockstep; CI makes staleness a hard failure.

## File Changes (grouped)

| Area | Action | Notes |
|------|--------|-------|
| `pnpm-workspace.yaml`, root `package.json`, `turbo.json`, root `pyproject.toml` | Create | Dual-workspace + task graph |
| `eslint.config.js`, `.prettierrc`, `[tool.ruff]` in root `pyproject.toml` | Create | Quality baseline |
| `apps/studio-web/`, `apps/control-plane-api/` | Create | Next.js / NestJS stubs + `Dockerfile` |
| `apps/runtime-api/`, `apps/standalone-runtime/` | Create | FastAPI/Python stubs + thin `package.json` + `pyproject.toml`; runtime-api gets `Dockerfile` |
| `packages/flow-schema`, `provider-contracts`, `shared-types` | Create | Dual schema-first layout (tree above) |
| `packages/observability` | Create | Dual non-codegen'd OTel wrappers |
| `packages/node-definitions`, `export-import` | Create | TS-primary stubs |
| `.github/workflows/ci.yml` | Create | Two-job CI |
| `docker-compose.yml`, `infrastructure/{docker,terraform,kubernetes}` | Create | 4-service compose + infra stubs |
| `examples/{basic-chat-bot,basic-voice-bot}`, `docs/{adr(empty),architecture,api,schemas}` | Create | Tree completeness |
| `CONTRIBUTING.md` / `docs/architecture` | Create | Conventional Commits + `type/description` branches + dual-workspace contributor guide |

## Testing Strategy

| Layer | What | How |
|-------|------|-----|
| Unit (TS) | Validators reject/accept sample docs; `SCHEMA_VERSION` const | Vitest in `flow-schema`/`provider-contracts`; Jest for control-plane-api |
| Unit (Py) | `validate_flow_ir` gate + Pydantic parse round-trip | pytest in each Python member |
| Contract | Generated code matches schema | **[Amended]** Turborepo `codegen` task, `dependsOn`-wired + cached by schema content hash (no committed output, no `git diff --exit-code`) |
| Integration | `docker compose up` → postgres healthy → 3 apps healthy | Compose healthchecks + `depends_on: service_healthy` |
| E2E | Deferred — no business logic in this change | n/a |

## Migration / Rollout

No migration — greenfield. Rollback = revert the single scaffolding commit (PRD file untouched).

## Open Questions

- [ ] `node-definitions` / `export-import` may need the dual pattern once they cross the boundary — revisit in Épica 3/6, not now.
- [ ] Multi-`schemaVersion` directory dispatch is designed but not built until a second calendar version exists.
- [ ] The JSON-Schema-as-source decision should be materialized as a formal ADR in the future `formalize-initial-adrs` change.
