# Tasks: scaffold-monorepo (Épica 1 — fundación del repositorio)

Legend: `[P]` = can run in parallel with sibling `[P]` tasks in the same phase. `[TEST]` = verification task. Unmarked tasks within a phase are sequential.

## Phase 1: Root Workspace Wiring (blocks all other phases)

- [x] 1.1 Create `pnpm-workspace.yaml` — `packages: ["apps/*", "packages/*"]`
- [x] 1.2 Create root `package.json` (private, pnpm workspaces, `turbo` devDependency, scripts `lint`/`test`/`build`/`codegen` delegating to `turbo run`)
- [x] 1.3 Create `turbo.json` — tasks `codegen` (outputs `src/generated/**`, `python/**/generated/**`), `build` (`dependsOn: ["^build"]`), `lint`, `typecheck` (`dependsOn: ["^build"]`), `test` (`dependsOn: ["^build"]`)
- [x] 1.4 Create root `pyproject.toml` with `[tool.uv.workspace]` members = `apps/runtime-api`, `apps/standalone-runtime`, `packages/flow-schema`, `packages/provider-contracts`, `packages/shared-types`, `packages/observability`
- [x] 1.5 Create root `.gitignore` (`node_modules`, `dist`, `.next`, `.turbo`, `.venv`, `__pycache__`)

## Phase 2: Root Quality Baseline (depends on 1.2, 1.4)

- [x] 2.1 Create `eslint.config.js` (flat config, TS + Node rules, applies repo-wide)
- [x] 2.2 Create `.prettierrc` + `.prettierignore`
- [x] 2.3 Add `[tool.ruff]` section to root `pyproject.toml` (line-length, target-version, `lint.select`, format config)
- [x] 2.4 Wire root `package.json` scripts to `turbo run lint/test/build/codegen`

## Phase 3: `packages/flow-schema` — canonical dual-language pattern (depends on Phase 1)

- [x] 3.1 Author `packages/flow-schema/schemas/{canvas,flow.ir,manifest,variables}.schema.json` (draft 2020-12, each with `schemaVersion` const `"2026-01"`)
- [x] 3.2 Write `packages/flow-schema/scripts/codegen.mjs` running `json-schema-to-typescript` + `datamodel-code-generator` against `schemas/*.json` — PIN both generators to an exact version (no `^`/`~` ranges); record the pinned versions in `docs/schemas/README.md` (task 11.4) — pinned versions actually used: `json-schema-to-typescript@15.0.4`, `datamodel-code-generator==0.26.3` (note: task text's `1.15.1` example was stale/nonexistent on the registry; 15.0.4 is the real latest at pin time — flag for whoever writes 11.4). **Amended post-Batch-1**: import-line merge bug fixed (was deduping by exact string equality, producing 4 duplicate `from pydantic import ...` lines instead of 1 merged line — now merges by `module -> Set<symbol>`); scope-limited to schemas with NO cross-file `$ref` (see design.md changelog) — do not extend to modular/`$ref` output without redesigning this script first.
- [x] 3.3 Generate `packages/flow-schema/src/generated/types.ts` via `codegen.mjs` — REAL codegen run (not hand-written fallback); `npx json-schema-to-typescript` and `uv run --with datamodel-code-generator==0.26.3` both executed successfully in this sandbox. **Amended post-Batch-1**: NOT committed to git — `codegen` is a real `dependsOn` of `build`/`test`/`typecheck` in root `turbo.json` (content-hash cached), output is `.gitignore`d; the original committed-output + CI-`git diff --exit-code` mechanism was dropped as redundant (see design.md changelog).
- [x] 3.4 Write `packages/flow-schema/src/validators.ts` — real Ajv-compiled `validateFlowIr`/`validateManifest`/`validateCanvas`/`validateVariables`
- [x] 3.5 Write `packages/flow-schema/src/index.ts` re-exporting generated types + validators + raw schema JSON + `SCHEMA_VERSION`
- [x] 3.6 Generate `packages/flow-schema/python/flow_schema/generated/models.py` (Pydantic v2) — REAL codegen run, merged from 4 per-schema invocations with a collision-safe rename pass (see codegen.mjs comments); regression-tested in 3.12. Same "not committed, turbo-cached" amendment as 3.3 applies here.
- [x] 3.7 Write `packages/flow-schema/python/flow_schema/validators.py` — real `jsonschema` Draft202012Validator wrappers per schema
- [x] 3.8 Write `packages/flow-schema/python/flow_schema/schemas.py` (loads bundled `schemas/*.json` as package data) + `__init__.py` exports
- [x] 3.9 Create `packages/flow-schema/package.json` (`@bot-genesis/flow-schema`; scripts `codegen`/`build=tsc`/`test=vitest`/`lint`), `tsconfig.json`, `vitest.config.ts` — `json-schema-to-typescript` pinned EXACT `"15.0.4"` (no `^`) as devDependency
- [x] 3.10 Create `packages/flow-schema/pyproject.toml` (hatchling, `schemas/` packaged as data via `force-include` + workspace-relative resolution in `schemas.py`) — `datamodel-code-generator` pinned EXACT `"==0.26.3"` in `[project.optional-dependencies] dev`; same exact-pin rule to be mirrored in `provider-contracts`/`shared-types` (tasks 4.1/4.2, next batch)
- [x] 3.11 [TEST] Vitest: validators accept valid / reject invalid sample docs; assert `SCHEMA_VERSION` — 12 tests, all passing for real (`npx vitest run`)
- [x] 3.12 [TEST] pytest: `validate_flow_ir` gate + Pydantic model parse round-trip — 13 tests, all passing for real (`uv run pytest`). **Amended post-Batch-1**: added `TestCodegenCollisionRename` (3 tests, now 16 total) pinning the `Type`/`VariablesType` rename behavior with real enum-value assertions so a future schema edit can't silently regress it.

## Phase 4: `packages/provider-contracts` & `packages/shared-types` — mirror pattern (depends on Phase 3)

- [x] 4.1 [P] Mirror flow-schema tree for `packages/provider-contracts` (schemas/, src/generated, validators.ts, index.ts, python/provider_contracts/*, package.json, pyproject.toml, tsconfig.json, vitest.config.ts). **Constraint (post-Batch-1 review)**: schemas MUST be self-contained — no `$ref` to `flow-schema`'s or `shared-types`' schemas; generated output is NOT committed (gitignored, turbo-cached, same as flow-schema). 4 schemas authored (llm/stt/tts/http-tool-provider), all self-contained, no cross-file `$ref`. **Amendment found this batch**: schemas use `"format": "uri"` (llm-provider's `baseUrl`, http-tool-provider's `url`) — Python's plain `jsonschema` package does NOT enforce `format` without the `[format]` extra (rfc3987), so `pyproject.toml`'s dependency was changed to `jsonschema[format]>=4.23,<5` and `validators.py` passes a shared `FormatChecker()` to every `Draft202012Validator(...)` call. flow-schema never hit this since none of its schemas use `format`.
- [x] 4.2 [P] Mirror flow-schema tree for `packages/shared-types` — only cross-boundary contracts under `schemas/` are codegen'd; TS-only UI helper types stay un-generated in `src/`. Same no-cross-schema-`$ref` constraint and not-committed/turbo-cached output as 4.1. 2 cross-boundary schemas authored (`run-request`, `run-result`, for the PRD's `/run` endpoint); TS-only `pagination.ts` (PageRequest/PageResult/toPageResult, consumed by control-plane-api + studio-web only) hand-written and re-exported from `src/index.ts` alongside the codegen'd types, NOT touched by `codegen.mjs`.
- [x] 4.3 [TEST][P] Vitest + pytest unit tests for `provider-contracts` validators — 15 Vitest + 15 pytest, all real, all passing.
- [x] 4.4 [TEST][P] Vitest + pytest unit tests for `shared-types` validators — 10 Vitest + 8 pytest, all real, all passing.

## Phase 5: `packages/observability` — dual, non-codegen'd (depends on Phase 1; parallel with Phase 3/4)

- [x] 5.1 [P] Write `packages/observability/src/index.ts` — real OTel Node SDK wrapper (tracer/meter init, exporter config). `initObservability()`/`getTracer()`/`getMeter()`, real `@opentelemetry/sdk-node` v0.221 + resources v2 API (`resourceFromAttributes`, not the deprecated `new Resource()`). Also exposes `forceFlush()` on the returned handle (NodeSDK itself doesn't expose one) — needed for real, network-free testing via an injected `InMemorySpanExporter`.
- [x] 5.2 [P] Write `packages/observability/python/observability/__init__.py` — real OTel Python SDK wrapper mirroring the TS API surface (`init_observability`/`get_tracer`/`get_meter`, `ObservabilityHandle.force_flush()`/`.shutdown()`).
- [x] 5.3 Create `packages/observability/package.json`, `tsconfig.json`, `pyproject.toml` (hatchling). Includes real Vitest (3 tests) + pytest (3 tests) suites, not required verbatim by this task line but written for the same rigor as Phase 3/4 (Standard mode: tests written alongside implementation).

## Phase 6: TS-primary package stubs (depends on Phase 1; parallel with Phase 3/4/5)

- [x] 6.1 [P] Create `packages/node-definitions/src/index.ts` with real placeholder node-registry contract types + `package.json`, `tsconfig.json`. `NodeRegistry` class + `BASE_NODE_DEFINITIONS` seeded with the PRD prompt-maestro's 6 node kinds (chat_input/llm/stt/tts/http_tool/chat_output) + `createDefaultNodeRegistry()`. 4 Vitest tests.
- [x] 6.2 [P] Create `packages/export-import/src/index.ts` with real placeholder export/import interface stubs + `package.json`, `tsconfig.json`. `ExportBundle`/`Exporter`/`Importer` contracts built on top of real `@bot-genesis/flow-schema` types (Manifest/FlowIr/VariablesManifest) via a workspace path dep. 1 Vitest test exercising a real bundle built from flow-schema-validated documents.

## Phase 7: Node apps — studio-web, control-plane-api (depends on Phase 3)

- [x] 7.1 [P] Scaffold `apps/studio-web` (Next.js, `app/` ≥2 levels, `package.json` w/ `@bot-genesis/flow-schema` path dep, `tsconfig.json`, `next.config.js`)
- [x] 7.2 Write `apps/studio-web/Dockerfile` (multi-stage Node build, real CMD)
- [x] 7.3 [P] Scaffold `apps/control-plane-api` (NestJS, `src/main.ts` + `src/app.module.ts` ≥2 levels, `package.json` w/ `@bot-genesis/flow-schema` + `@bot-genesis/shared-types` path deps, jest config, `tsconfig.json`)
- [x] 7.4 Write `apps/control-plane-api/Dockerfile` (multi-stage Node build, real CMD)
- [x] 7.5 [TEST] Jest smoke test — `control-plane-api` `AppModule` bootstraps
- [x] 7.6 [TEST] Vitest smoke test — `studio-web` root component renders

## Phase 8: Python apps — runtime-api, standalone-runtime (depends on Phase 3 AND 8.0; parallel with Phase 7)

- [x] 8.0 **NEW (post-Batch-1 architecture review, user decision)** Scaffold `packages/flow-executor` — a new Python-only shared package (not in the PRD's original 6-package list), added because `apps/runtime-api` and `apps/standalone-runtime` must execute Flow IR identically (export-first differentiator), and a dedicated shared package avoids `standalone-runtime` (meant to be independently deployable) depending directly on another app's internals. Structural stub only — the actual executor is real business logic, out of scope for this scaffolding change (belongs to a future Épica 5 "runtime MVP" change): a documented interface (e.g. `def execute(flow_ir: FlowIr) -> ExecutionResult: raise NotImplementedError(...)`) with a clear docstring, not a bare empty file. **Open question to flag in the stub's docstring/README for whoever implements Épica 5**: whether this executor should be built on LangGraph (nodes/edges/state/cycles map naturally onto `flow.ir.json`'s shape) or a custom interpreter — NOT decided here, deliberately deferred past this scaffolding change.
- [x] 8.1 [P] Scaffold `apps/runtime-api` (FastAPI, `app/main.py` + `app/api/` ≥2 levels, real `uvicorn` app importing `flow_schema` + `flow_executor`)
- [x] 8.2 Create `apps/runtime-api/pyproject.toml` (uv workspace member, deps fastapi/uvicorn/flow-schema/flow-executor path deps) + thin `package.json` bridging `lint`/`test`/`build`/`dev` to `uv run`
- [x] 8.3 Write `apps/runtime-api/Dockerfile` (python slim, uv install, real CMD `uvicorn`)
- [x] 8.4 [P] Scaffold `apps/standalone-runtime` (`src/standalone_runtime/` ≥2 levels, imports `flow_executor` as a normal uv-workspace path dependency — NOT from `runtime-api` directly) — NO Dockerfile, NOT added to docker-compose
- [x] 8.5 Create `apps/standalone-runtime/pyproject.toml` (uv workspace member, `flow-executor` + `flow-schema` path deps) + thin `package.json` (`lint`/`test`/`build` only — no `dev`/compose wiring)
- [x] 8.6 [TEST] pytest smoke test — `runtime-api` health endpoint
- [x] 8.7 [TEST] pytest smoke test — `standalone-runtime` entrypoint import
- [x] 8.8 [TEST] pytest — both `runtime-api` and `standalone-runtime` import the SAME `flow_executor.execute` (identity check, not just "a function with the same name") — regression guard against the two apps silently drifting onto divergent copies

## Phase 9: docker-compose.yml & infra wiring (depends on Phase 7 + 8 Dockerfiles)

- [x] 9.1 Create `docker-compose.yml` — `postgres` (pgvector/pgvector:pg17, `pg_isready` healthcheck, `pgdata` volume) + `control-plane-api` (`depends_on: postgres healthy`) + `runtime-api` (`depends_on: postgres healthy`) + `studio-web` (`depends_on: control-plane-api`); `standalone-runtime` deliberately absent
- [x] 9.2 Create `infrastructure/docker/postgres/` placeholder subdirectory (≥2 levels) for future compose overrides
- [x] 9.3 [P] Create `infrastructure/terraform/modules/` and `infrastructure/kubernetes/manifests/` stub subdirectories (≥2 levels each) for tree completeness

## Phase 10: CI Pipeline (depends on Phases 1–9 so job steps reference real scripts)

- [x] 10.1 Create `.github/workflows/ci.yml` `node` job — checkout, `pnpm/action-setup`, `setup-node` w/ pnpm cache, `pnpm install --frozen-lockfile`, `pnpm turbo run lint typecheck test build` (codegen runs implicitly as a `dependsOn` of build/test/typecheck per turbo.json — NO separate `git diff --exit-code` step; that mechanism was dropped post-Batch-1, see design.md's Architecture Decisions Changelog)
- [x] 10.2 Add `python` job to `ci.yml` — checkout, `astral-sh/setup-uv`, `uv sync` (installs `pytest`+`ruff` from root `[dependency-groups].dev` — do NOT scope with `--extra`/`--project`, that masks the exact bug found in Batch 1 verification), `uv run ruff check .`, `uv run ruff format --check .`, `uv run pytest`
- [x] 10.3 Confirm both jobs run in parallel (no `needs:` between them) on `push: [main]` + `pull_request`

## Phase 11: Tree completeness — docs & examples (parallel with Phase 9/10)

- [x] 11.1 [P] Create `docs/adr/` as an EMPTY directory placeholder (`.gitkeep` only — formalization deferred to `formalize-initial-adrs`)
- [x] 11.2 [P] Write `docs/architecture/overview.md` with real dual-workspace + package-layout explanation
- [x] 11.3 [P] Create `docs/api/openapi/` stub subdirectory (≥2 levels) for future API reference
- [x] 11.4 [P] Write `docs/schemas/README.md` explaining `schemas/*.json` as canonical source + codegen flow
- [x] 11.5 [P] Create `examples/basic-chat-bot/flows/` and `examples/basic-voice-bot/flows/` stub subdirectories (≥2 levels each) with README noting `standalone-runtime` export validation happens here later

## Phase 12: Contributor documentation (depends on Phase 1–9 conventions)

- [x] 12.1 Write `CONTRIBUTING.md` — Conventional Commits format + `type/description` branch naming (no issue-first gate, no labels, no PR template)
- [x] 12.2 Extend `docs/architecture/overview.md` with dual-workspace (pnpm+uv) contributor guide: thin `package.json` wrapper pattern, `turbo run` driving both languages

## Phase 13: Verification — Success Criteria (sequential, depends on ALL prior phases)

- [x] 13.1 [TEST] `pnpm install` + `uv sync` succeed from a clean checkout
- [x] 13.2 [TEST] `pnpm turbo run lint test build` green across all workspace members
- [x] 13.3 [TEST] Both CI jobs (`node`, `python`) pass on a PR (no drift-guard step — that mechanism was dropped post-Batch-1, see design.md's Architecture Decisions Changelog; already verified locally via bare command runs in Batches 1-4)
- [x] 13.4 [TEST] `docker compose up` brings postgres + control-plane-api + runtime-api + studio-web to healthy
- [x] 13.5 [TEST] Full target tree exists with ≥2 directory levels everywhere; `docs/adr/` present (empty)
- [x] 13.6 [TEST] Conventional Commits + branch naming documented in `CONTRIBUTING.md`

## Dependency Summary

`Phase 1 → 2 → 3 → {4, 5, 6 in parallel} → {7, 8 in parallel} → 9 → 10 → {11, 12 can start once conventions/tree are stable, parallel with 9/10} → 13 (final gate)`
