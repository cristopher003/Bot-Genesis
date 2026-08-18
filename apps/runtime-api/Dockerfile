# syntax=docker/dockerfile:1
# apps/runtime-api (FastAPI, ADR-0006) — multi-stage build.
# Build context is the MONOREPO ROOT (see docker-compose.yml:
# `build: { context: ., dockerfile: apps/runtime-api/Dockerfile }`) because
# this app depends on several workspace-local uv path packages
# (flow-schema, flow-executor, provider-contracts, observability,
# shared-types).
#
# IMPORTANT (fixed in Batch 4 — real bug found via a from-scratch build):
# codegen output (`src/generated/**`, `python/**/generated/**`) is
# .gitignore'd, NOT committed (see design.md's Architecture Decisions
# Changelog — Turborepo regenerates + caches it, keyed on schema content
# hash). A genuinely fresh checkout therefore has NONE of it on disk. This
# Dockerfile previously only ran `uv sync --no-dev`, which builds/installs
# the Python packages WITHOUT ever generating `python/*/generated/models.py`
# — the image built "successfully" but every import of `flow_schema` (and
# `provider_contracts`/`shared_types`) raised `ModuleNotFoundError:
# No module named 'flow_schema.generated'` at runtime. The dedicated
# `codegen` stage below actually runs codegen for the 3 dual-language
# packages this app depends on before the Python `builder` stage copies
# their generated output in.

FROM python:3.11-slim AS base
RUN pip install --no-cache-dir uv
WORKDIR /repo

# ---- deps: resolve the whole uv workspace (needed for path deps) ----
FROM base AS deps
COPY pyproject.toml uv.lock ./
COPY apps/runtime-api/pyproject.toml apps/runtime-api/pyproject.toml
COPY apps/standalone-runtime/pyproject.toml apps/standalone-runtime/pyproject.toml
COPY packages/flow-schema/pyproject.toml packages/flow-schema/pyproject.toml
COPY packages/flow-executor/pyproject.toml packages/flow-executor/pyproject.toml
COPY packages/provider-contracts/pyproject.toml packages/provider-contracts/pyproject.toml
COPY packages/shared-types/pyproject.toml packages/shared-types/pyproject.toml
COPY packages/observability/pyproject.toml packages/observability/pyproject.toml

# ---- codegen: real Node+pnpm+uv run of the 3 dual-language packages'
# codegen.mjs (flow-schema, provider-contracts, shared-types) — the same
# generators CI/dev run via `pnpm turbo run codegen`. `uv` is copied in from
# Astral's official distroless image (COPY --from=<image>) rather than
# pip-installed, since this stage's base is Node, not Python.
FROM node:20-slim AS codegen
COPY --from=ghcr.io/astral-sh/uv:0.5.11 /uv /usr/local/bin/uv
RUN corepack enable
WORKDIR /repo
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json turbo.json ./
COPY packages/flow-schema packages/flow-schema
COPY packages/provider-contracts packages/provider-contracts
COPY packages/shared-types packages/shared-types
RUN pnpm install --frozen-lockfile
RUN pnpm turbo run codegen \
    --filter=@bot-genesis/flow-schema \
    --filter=@bot-genesis/provider-contracts \
    --filter=@bot-genesis/shared-types

# ---- builder: copy real source, drop in the real codegen output, sync the
# workspace for real ----
FROM deps AS builder
COPY packages/flow-schema packages/flow-schema
COPY packages/flow-executor packages/flow-executor
COPY packages/provider-contracts packages/provider-contracts
COPY packages/shared-types packages/shared-types
COPY packages/observability packages/observability
COPY apps/runtime-api apps/runtime-api
COPY apps/standalone-runtime apps/standalone-runtime
COPY --from=codegen /repo/packages/flow-schema/python/flow_schema/generated packages/flow-schema/python/flow_schema/generated
COPY --from=codegen /repo/packages/provider-contracts/python/provider_contracts/generated packages/provider-contracts/python/provider_contracts/generated
COPY --from=codegen /repo/packages/shared-types/python/shared_types/generated packages/shared-types/python/shared_types/generated
RUN uv sync --no-dev

# ---- runner: minimal image, real uvicorn CMD ----
FROM base AS runner
ENV PATH="/repo/.venv/bin:$PATH"
COPY --from=builder /repo /repo
WORKDIR /repo/apps/runtime-api
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
