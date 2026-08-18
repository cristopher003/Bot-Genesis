# syntax=docker/dockerfile:1
# apps/studio-web (Next.js, ADR-0004) — multi-stage build.
# Build context is the MONOREPO ROOT (see docker-compose.yml:
# `build: { context: ., dockerfile: apps/studio-web/Dockerfile }`) because
# this app depends on the workspace-local @bot-genesis/flow-schema package.
#
# IMPORTANT (fixed in Batch 4 — real bug found via a from-scratch build):
# `pnpm turbo run build --filter=@bot-genesis/studio-web` transitively runs
# `codegen` for its dual-language workspace dep (flow-schema) per
# turbo.json's `build: { dependsOn: ["^build", "codegen"] }` wiring.
# flow-schema's `scripts/codegen.mjs` unconditionally shells out to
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
COPY apps/studio-web/package.json apps/studio-web/package.json
COPY packages ./packages
RUN pnpm install --frozen-lockfile

# ---- builder: build only this app (and its workspace deps) via turbo ----
FROM deps AS builder
WORKDIR /repo
COPY apps/studio-web apps/studio-web
COPY eslint.config.js .prettierrc ./
RUN pnpm turbo run build --filter=@bot-genesis/studio-web

# ---- runner: minimal image running Next's standalone server output ----
FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
COPY --from=builder /repo/apps/studio-web/.next/standalone ./
COPY --from=builder /repo/apps/studio-web/.next/static ./apps/studio-web/.next/static
COPY --from=builder /repo/apps/studio-web/public ./apps/studio-web/public

# Workspace Ajv validators use createRequire(import.meta.url). Webpack keeps that
# as createRequire("file:///repo/packages/<pkg>/dist/validators.js"), so those
# absolute paths (and the small pnpm slices they resolve) must exist in the runner.
COPY --from=builder /repo/packages/provider-contracts /repo/packages/provider-contracts
COPY --from=builder /repo/packages/flow-schema /repo/packages/flow-schema
COPY --from=builder /repo/node_modules/.pnpm/ajv@8.20.0 /repo/node_modules/.pnpm/ajv@8.20.0
COPY --from=builder /repo/node_modules/.pnpm/ajv-formats@3.0.1_ajv@8.20.0 /repo/node_modules/.pnpm/ajv-formats@3.0.1_ajv@8.20.0
COPY --from=builder /repo/node_modules/.pnpm/fast-deep-equal@3.1.3 /repo/node_modules/.pnpm/fast-deep-equal@3.1.3
COPY --from=builder /repo/node_modules/.pnpm/fast-uri@3.1.4 /repo/node_modules/.pnpm/fast-uri@3.1.4
COPY --from=builder /repo/node_modules/.pnpm/json-schema-traverse@1.0.0 /repo/node_modules/.pnpm/json-schema-traverse@1.0.0
COPY --from=builder /repo/node_modules/.pnpm/require-from-string@2.0.2 /repo/node_modules/.pnpm/require-from-string@2.0.2

EXPOSE 3000
CMD ["node", "apps/studio-web/server.js"]
