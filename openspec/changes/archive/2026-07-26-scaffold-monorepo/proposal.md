# Proposal: scaffold-monorepo (Épica 1 — fundación del repositorio)

## Intent

Greenfield repo has only the PRD. Nothing can be built until the monorepo skeleton, tooling, and CI baseline exist. This change lays the FOUNDATION so Épicas 2+ have a wired, lintable, testable, dev-runnable tree — pure scaffolding, no business logic.

## Scope

### In Scope
- pnpm workspace + Turborepo (`pnpm-workspace.yaml`, root `package.json`, `turbo.json`)
- uv workspace (root `pyproject.toml` `[tool.uv.workspace]`); Python members wrapped with thin `package.json`s for Turborepo task-graph inclusion
- Target tree: `apps/{studio-web, control-plane-api, runtime-api, standalone-runtime}`, `packages/{flow-schema, provider-contracts, node-definitions, export-import, observability, shared-types}`, `infrastructure/{docker,terraform,kubernetes}`, `examples/{basic-chat-bot,basic-voice-bot}`, `docs/{adr,architecture,api,schemas}` (stubs)
- Lint/format/test baseline: ESLint+Prettier repo-wide; Jest (control-plane-api/Nest), Vitest (studio-web + TS pkgs); ruff + pytest (Python)
- Two-job GitHub Actions CI: `node` (pnpm+turbo) and `python` (setup-uv → uv sync → ruff → pytest)
- Dev `docker-compose.yml`: postgres (pgvector/pgvector:pg17, healthcheck) + control-plane-api + runtime-api + studio-web stubs; per-app stub Dockerfiles
- Conventions: Conventional Commits + `type/description` branch naming; Changesets on JS/TS side

### Out of Scope
- `standalone-runtime` in dev compose — export-first architecture (ADR-0002); runs independently, validated later via `examples/`
- OTel collector/Jaeger/Grafana backend — ADR-0008 mandates SDK instrumentation only at this stage
- ADR formalization — `docs/adr/` created EMPTY as placeholder; formalizing the PRD's 10 ADRs into `docs/adr/ADR-{NNNN}-{kebab}.md` (arch-adr canonical format) is deferred to a separate `formalize-initial-adrs` change. Deliberate deviation from arch-scaffolder's usual ADR-0001 default.
- ATL issue-first `status:approved` gate, label taxonomy, PR template ceremony — premature process
- Any business logic (bot/canvas/runtime/Flow IR), Turborepo remote cache, mypy/pyright

## Capabilities

### New Capabilities
None — pure structural scaffolding, no spec-level behavior.

### Modified Capabilities
None.

## Approach

Dual parallel workspaces (pnpm + uv) driven top-down by Turborepo. `standalone-runtime` and `runtime-api` are BOTH Python (reuse runtime-api's Flow IR executor — 2 Node + 2 Python split). TS apps: Next.js (studio-web), NestJS (control-plane-api). All generated files carry real config content — no bare TODO stubs in structural wiring. Minimum 2 directory levels throughout.

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| root (`pnpm-workspace.yaml`, `package.json`, `turbo.json`, `pyproject.toml`) | New | Dual-workspace + task graph |
| `apps/studio-web`, `apps/control-plane-api` | New | Node/TS (Next.js, NestJS) stubs |
| `apps/runtime-api`, `apps/standalone-runtime` | New | Python stubs (uv members + thin `package.json`) |
| `packages/*` (6) | New | Shared package skeletons; flow-schema/provider-contracts/shared-types flagged for dual TS+Pydantic layout (design phase) |
| `.github/workflows/ci.yml` | New | Two-job CI (node, python) |
| `infrastructure/docker`, `docker-compose.yml`, Dockerfiles | New | 4-service dev compose |
| root lint/format (`eslint.config.js`, `.prettierrc`, ruff cfg) | New | Baseline quality gates |
| `docs/adr` | New (empty) | Placeholder — formalization deferred |
| `examples/*`, `infrastructure/{terraform,kubernetes}` | New (stub) | Tree completeness |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Dual pnpm+uv workspaces confuse contributors | Med | Clear `docs/architecture` contributor doc; consistent wrapper pattern |
| Python wrapper `package.json` is a Turborepo workaround | Low | Precedented pattern; documented; revisit if Nx needed later |
| Dual TS+Python package layout unresolved | Med | Explicitly deferred to sdd-design |
| Scope creep (OTel/standalone-runtime/remote cache) | Med | Listed as explicit exclusions above |

## Rollback Plan

Early-stage scaffolding on a greenfield repo — rollback is trivial: revert the single scaffolding commit (or `git clean -fdx` the generated tree). No data, no migrations, no dependents. The only pre-existing artifact (`paquete-arranque-plataforma-bots.md`) is untouched.

## Dependencies

- Locked ADR-0001..0010 (product decisions)
- Tooling availability: pnpm, Node LTS, uv, Docker/Compose in dev + CI

## Success Criteria

- [ ] `pnpm install` + `uv sync` succeed from clean checkout
- [ ] `turbo run lint test build` green across all workspace members
- [ ] Both CI jobs (node, python) pass on a PR
- [ ] `docker compose up` brings postgres + 3 stub apps healthy
- [ ] Full target tree exists with ≥2 directory levels; `docs/adr/` present (empty)
- [ ] Conventional Commits + branch naming documented
