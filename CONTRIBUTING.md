# Contributing to Bot-Genesis

This document covers the two things every contributor needs before their
first commit: how to write a commit message, and how to name a branch.
That's it — see [`docs/architecture/overview.md`](docs/architecture/overview.md)
for the monorepo's technical shape (dual pnpm+uv workspaces, the
JSON-Schema-as-canonical-source pattern, the Turborepo bridge).

## Commit messages: Conventional Commits

Every commit message MUST follow the
[Conventional Commits](https://www.conventionalcommits.org/) format:

```text
type(scope): description
```

- **`type`** — one of:
  - `feat` — a new feature or capability
  - `fix` — a bug fix
  - `docs` — documentation only (like this file)
  - `style` — formatting, whitespace, missing semicolons — no code
    behavior change
  - `refactor` — code change that neither fixes a bug nor adds a feature
  - `perf` — a performance improvement
  - `test` — adding or correcting tests
  - `build` — changes to the build system or external dependencies
    (`pnpm`, `uv`, `turbo.json`, Dockerfiles)
  - `ci` — changes to CI configuration (`.github/workflows/`)
  - `chore` — anything else that doesn't fit the above (repo maintenance,
    tooling config)
- **`scope`** (optional but encouraged) — the affected package/app,
  e.g. `flow-schema`, `runtime-api`, `studio-web`, `docs`. Use the
  directory's own name (without `apps/`/`packages/` prefix).
- **`description`** — imperative mood, lowercase, no trailing period:
  `add flow.ir validator`, not `Added flow.ir Validator.`

Examples:

```text
feat(flow-schema): add manifest.schema.json variables validator
fix(control-plane-api): resolve ConfigService injection order in AppModule
docs(architecture): explain the thin package.json to uv run bridge
build(runtime-api): add codegen stage to Dockerfile for fresh checkouts
ci: run node and python CI jobs in parallel
chore: bump turbo to 2.3.3
```

Multi-paragraph bodies and `BREAKING CHANGE:` footers are welcome when a
one-line summary isn't enough — the one-line `type(scope): description`
header is the only hard requirement.

## Branch naming

Branches follow `type/description`, using the same `type` vocabulary as
commits above:

```text
feat/provider-contracts-http-tool-schema
fix/pytest-import-mode-collision
docs/architecture-overview
build/docker-codegen-stage
chore/bump-turbo
```

Keep `description` short, kebab-case, and specific enough that a teammate
scanning `git branch -a` understands the branch's purpose without opening
it.

## What this project deliberately does NOT require

This is stated explicitly, on purpose, because it's an easy default to
reach for and would be the wrong default here: **there is no issue-first
approval gate, no label taxonomy, and no PR template ceremony in this
project.** You do not need an approved issue before opening a PR, you do
not need to apply labels, and there is no mandatory PR template to fill
out. This was a deliberate decision made during this change's exploration
phase (Batch 1) — that tooling belongs to a different project's process,
not to Bot-Genesis, and was not adopted here. If a future change wants to
introduce any of that, it should do so explicitly and intentionally, not by
someone quietly assuming it's already the norm.

What IS expected, without needing a checklist for it: keep commits scoped
and readable (Conventional Commits above), keep `pnpm turbo run lint test
build` and `uv run pytest` green before opening a PR (see
[`docs/architecture/overview.md`](docs/architecture/overview.md)'s
Contributor Guide for the exact commands), and write real code — no bare
empty placeholder files or unexplained TODOs (see the PRD's own "Requisito
de calidad": stubs must be explicit and documented, not decorative).
