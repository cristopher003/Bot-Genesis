# syntax=docker/dockerfile:1
# apps/control-plane-api (NestJS, ADR-0005) — multi-stage build.
# Build context is the MONOREPO ROOT (see docker-compose.yml:
# `build: { context: ., dockerfile: apps/control-plane-api/Dockerfile }`)
# because this app depends on the workspace-local @bot-genesis/flow-schema
# and @bot-genesis/shared-types packages.
#
# IMPORTANT (fixed in Batch 4 — real bug found via a from-scratch build):
# `pnpm turbo run build --filter=@bot-genesis/control-plane-api` transitively
# runs `codegen` for its two dual-language workspace deps (flow-schema,
# shared-types) per turbo.json's `build: { dependsOn: ["^build", "codegen"] }`
# wiring. Each package's `scripts/codegen.mjs` unconditionally shells out to
# `uv run --with datamodel-code-generator …` to generate the PYTHON side too
# (one script produces both languages' output in one run — see design.md).
# Without `uv` on PATH, that spawn failed with `ENOENT` and the whole build
# task failed — confirmed by a real `--no-cache` build in this batch. `uv` is
# copied in from Astral's official distroless image so `codegen.mjs` can run
# for real, even though this app's own runtime never touches Python.
FROM node:20-slim AS base
COPY --from=ghcr.io/astral-sh/uv:0.5.11 /uv /usr/local/bin/uv
RUN corepack enable

# ---- deps: install the full pnpm workspace (needed for workspace: deps) ----
FROM base AS deps
WORKDIR /repo
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json turbo.json ./
COPY apps/control-plane-api/package.json apps/control-plane-api/package.json
COPY packages ./packages
RUN pnpm install --frozen-lockfile

# ---- builder: build only this app (and its workspace deps) via turbo ----
FROM deps AS builder
WORKDIR /repo
COPY apps/control-plane-api apps/control-plane-api
COPY eslint.config.js .prettierrc ./
RUN pnpm turbo run build --filter=@bot-genesis/control-plane-api

# ---- runner: production node_modules only + compiled dist ----
FROM base AS prod-deps
WORKDIR /repo
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json turbo.json ./
COPY apps/control-plane-api/package.json apps/control-plane-api/package.json
COPY packages ./packages
RUN pnpm install --frozen-lockfile --prod --filter=@bot-genesis/control-plane-api...

FROM base AS runner
WORKDIR /repo
ENV NODE_ENV=production
ENV PORT=3001
COPY --from=prod-deps /repo/node_modules ./node_modules
# NOTE (fixed in Batch 4 — real bug found via a from-scratch build): this
# MUST come from `builder`, not `prod-deps`. `prod-deps` only ever ran
# `pnpm install --prod` — it never runs `codegen`/`tsc`, so its `packages/`
# tree has no `dist/generated/**` (or any `dist/` at all on a genuinely
# fresh checkout, since `dist/` is .gitignore'd). Copying it from
# `prod-deps` "worked" locally only because a stale, partially-built
# `packages/*/dist` happened to already exist on this sandbox's disk from
# earlier dev-session builds — confirmed broken with a real
# `ERR_MODULE_NOT_FOUND: .../dist/generated/types.js` boot failure before
# this fix. `builder` is the ONLY stage that ran the real `codegen`+`tsc`
# for flow-schema/shared-types in THIS build, so it is the only correct
# source for their compiled output.
COPY --from=builder /repo/packages ./packages
COPY --from=prod-deps /repo/apps/control-plane-api/node_modules ./apps/control-plane-api/node_modules
COPY --from=builder /repo/apps/control-plane-api/dist ./apps/control-plane-api/dist
COPY --from=builder /repo/apps/control-plane-api/package.json ./apps/control-plane-api/package.json
# Committed migration SQL — read at RUNTIME by dist/database/migrate.js
# (drizzle's migrator loads meta/_journal.json + each .sql from disk).
# Migrations are NEVER applied on boot; run them explicitly, e.g.
#   docker compose run --rm control-plane-api \
#     node apps/control-plane-api/dist/database/migrate.js
COPY --from=builder /repo/apps/control-plane-api/drizzle ./apps/control-plane-api/drizzle

EXPOSE 3001
CMD ["node", "apps/control-plane-api/dist/main.js"]
