# Exploration: scaffold-monorepo (Épica 1 — fundación del repositorio)

## Current State

Greenfield repo — the only file present is `paquete-arranque-plataforma-bots.md` at the project root (PRD + ADR-0001..0010, all `accepted`, + backlog + master prompt). No git repo, no code, no package manager files, no CI, no Docker files exist yet. Stack is already locked via ADR-0001..0010 — this exploration does not re-litigate them, only investigates HOW to scaffold Épica 1's 4 backlog stories on top of them.

Target tree per the PRD's "Monorepo inicial" section:
```
apps/{studio-web, control-plane-api, runtime-api, standalone-runtime}
packages/{flow-schema, provider-contracts, node-definitions, export-import, observability, shared-types}
infrastructure/{docker, terraform, kubernetes}
examples/{basic-chat-bot, basic-voice-bot}
docs/{adr, architecture, api, schemas}
```

## Affected Areas (to be CREATED — nothing exists yet)

- `pnpm-workspace.yaml`, root `package.json`, `turbo.json` — JS/TS workspace + task graph
- root `pyproject.toml` with `[tool.uv.workspace]` — Python workspace, parallel to the pnpm one
- `apps/studio-web/`, `apps/control-plane-api/` — Node/TS (Next.js, NestJS)
- `apps/runtime-api/`, `apps/standalone-runtime/` — very likely BOTH Python (see Risks — probably a 2 Node + 2 Python split, not 2+1)
- `packages/*` — six shared packages; at least `flow-schema`, `provider-contracts`, `shared-types` need dual TS+Pydantic artifacts per Épica 3's backlog
- `docker-compose.yml` + per-app stub `Dockerfile`s
- `.github/workflows/ci.yml`
- `docs/adr/` — currently empty; PRD's 10 ADRs are prose only, not formal files (see flag below)
- Root lint/format configs (`eslint.config.js`, `.prettierrc`, `pyproject.toml [tool.ruff]`)
- Branch/commit convention docs — no `.github/` templates exist

## Approaches — monorepo tooling (central decision)

1. **Plain npm/pnpm workspaces only (no orchestrator)**
   - Pros: zero extra tooling, works today
   - Cons: no task graph/caching/affected-runs; cross-language (Node+Python) orchestration hand-rolled via Makefile/CI steps; scales poorly once Épica 2+ lands
   - Effort: Low setup, Medium ongoing

2. **pnpm workspaces + Turborepo** (recommended)
   - Pros: single `turbo.json`, task graph + caching, incremental "affected" runs, Vercel-maintained (same ecosystem as the ADR-0004 Next.js choice); well-documented pattern for wrapping the Python app(s) — give each a `package.json` with `name`+`scripts` shelling out to `uv run ...`, so Turborepo's pipeline treats it as a normal workspace member
   - Cons: Python isn't first-class, the wrapper is a workaround
   - Effort: Low-Medium

3. **Nx + community Python plugin (`@nxlv/python`)**
   - Pros: genuine polyglot plugin support, stronger affected-graph analysis, enforceable module boundaries
   - Cons: heavier `project.json` ceremony, steeper learning curve, community (non-core) Python plugin = staleness risk, likely over-engineered for a greenfield MVP
   - Effort: Medium-High

Package manager base (orthogonal): **pnpm** over npm/yarn regardless of orchestrator choice.

## Supporting Analysis

**Python layout**: `uv` (Astral) recommended over Poetry — faster, single lockfile, native `[tool.uv.workspace]` (Cargo-workspace-like) letting `runtime-api`, `standalone-runtime`, and Python-side shared packages reference each other via path deps. This creates a second, parallel workspace system alongside pnpm's — both driven from the top by Turborepo. Needs clear documentation for contributors.

**Lint/format/test + CI**: ESLint+Prettier repo-wide on TS; Jest for `control-plane-api` (Nest CLI/ecosystem default, avoid fighting it), Vitest for `studio-web`/TS packages. `ruff` (lint+format) + `pytest` on Python; defer mypy/pyright. GitHub Actions: two parallel jobs — `node` (pnpm+turbo) and `python` (`astral-sh/setup-uv` → `uv sync` → `ruff check/format --check` → `pytest`). Turborepo remote cache deferred (not needed at this scale).

**Docker Compose**: `pgvector/pgvector:pg17` is the official, pgvector-org-maintained image. Minimal 4-service dev compose: `postgres` (pgvector image, healthcheck), `control-plane-api` (stub, `depends_on: postgres healthy`), `runtime-api` (stub), `studio-web` (stub). Explicitly deferred: `standalone-runtime` (must NOT join the main dev compose — ADR-0002's export-first architecture depends on it running independently; validated later via `examples/`), and the full OTel collector/Jaeger/Grafana stack (ADR-0008 mandates SDK instrumentation, not a running collector, at this stage).

**Branch/versioning**: `~/.claude/skills/branch-pr/SKILL.md` and `~/.claude/skills/issue-creation/SKILL.md` are built for "Agent Teams Lite," a different, bash-scripts-oriented project. Conventional Commits + `type/description` branch naming are generic and tool-agnostic — reasonable to adopt as-is. The `status:approved` issue-first gate, label taxonomy, PR template content, and GH Actions job names are ATL-specific enforcement tied to ATL's own files — NOT something to silently copy; bot-genesis has no `.github/` scaffolding yet and would need its own. Flagging the issue-first gate as an open product decision rather than auto-adopting it. For versioning: Changesets on the JS/TS side; Python apps don't need PyPI-style semver (internal); keep the PRD's own `schemaVersion` (e.g. `"2026-01"` in `flow.ir.json`/`manifest.json`) as a distinct versioning axis from repo release tags.

## ADR Formalization Flag

The PRD's 10 ADRs are prose-only (Status/Contexto/Decisión/Consecuencias) — missing "Alternatives Considered", "Risks", "Validation Criteria" required by the `arch-adr` skill's canonical format, and not yet materialized as `docs/adr/ADR-{NNNN}-{kebab-title}.md`. None of Épica 1's 4 stories explicitly ask for this. Recommend treating full formalization as a **separate change** (e.g. `formalize-initial-adrs`) — it's analysis/writing work, not scaffolding — while `scaffold-monorepo` still creates the `docs/adr/` directory as a placeholder so the target tree isn't half-built. Flagged for explicit confirmation, not pre-decided.

## Recommendation

pnpm workspaces + Turborepo (JS/TS) + uv workspace (Python), Python apps/packages wrapped with thin `package.json`s for uniform task-graph inclusion. ESLint+Prettier + Jest(Nest)/Vitest(rest) on TS; ruff+pytest on Python. Two-job GitHub Actions CI. Four-service dev Docker Compose (postgres/pgvector + three stub apps), with `standalone-runtime` and the OTel collector stack explicitly deferred. Adopt Conventional Commits + `type/description` branches now; treat the ATL issue-first gate and full ADR formalization as open decisions for `sdd-propose`, not silent inheritances.

## Risks

- `standalone-runtime`'s language isn't pinned by any ADR — likely Python (reuses runtime-api's Flow IR executor), making this a 2 Node + 2 Python split rather than 2+1; needs confirmation before `sdd-design`.
- Dual workspace systems (pnpm + uv) side by side — precedented but needs clear contributor docs.
- Adopting ATL's issue-first `status:approved` gate wholesale may be premature ceremony — flagged as a product decision.
- ADR-0001 (mandating formal ADRs) is technically unimplemented until `docs/adr/*.md` exist — flagged for a separate change, not silently dropped.
- Packages needing dual TS+Python artifacts (flow-schema, provider-contracts, shared-types) need an explicit layout decision before `sdd-design`.
- Turborepo remote cache and OTel collector backend are deferred by design — must not silently creep into this change's scope.

## Open Questions for sdd-propose

1. Confirm `standalone-runtime`'s language (assumed Python, reusing the Flow IR executor).
2. Confirm whether to adopt the ATL-style issue-first PR gate (`status:approved` required before any PR) or a lighter convention.
3. Confirm whether ADR formalization (making the PRD's 10 ADRs into proper `docs/adr/*.md` files) is in-scope for this change or split into a separate `formalize-initial-adrs` change.

## Status

Ready for proposal, pending the three open questions above.
