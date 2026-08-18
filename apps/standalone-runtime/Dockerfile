# syntax=docker/dockerfile:1
# Standalone exported-bundle runner. Build context = monorepo root.
# Does NOT join the platform docker-compose.yml stack (ADR-0002).

FROM python:3.11-slim AS base
RUN pip install --no-cache-dir uv
WORKDIR /repo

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

FROM base AS builder
COPY pyproject.toml uv.lock ./
COPY apps/runtime-api/pyproject.toml apps/runtime-api/pyproject.toml
COPY apps/standalone-runtime/pyproject.toml apps/standalone-runtime/pyproject.toml
COPY packages/flow-schema/pyproject.toml packages/flow-schema/pyproject.toml
COPY packages/flow-executor/pyproject.toml packages/flow-executor/pyproject.toml
COPY packages/provider-contracts/pyproject.toml packages/provider-contracts/pyproject.toml
COPY packages/shared-types/pyproject.toml packages/shared-types/pyproject.toml
COPY packages/observability/pyproject.toml packages/observability/pyproject.toml
COPY packages/flow-schema packages/flow-schema
COPY packages/flow-executor packages/flow-executor
COPY packages/provider-contracts packages/provider-contracts
COPY packages/shared-types packages/shared-types
COPY packages/observability packages/observability
COPY apps/standalone-runtime apps/standalone-runtime
COPY apps/runtime-api/pyproject.toml apps/runtime-api/pyproject.toml
COPY --from=codegen /repo/packages/flow-schema/python/flow_schema/generated packages/flow-schema/python/flow_schema/generated
COPY --from=codegen /repo/packages/provider-contracts/python/provider_contracts/generated packages/provider-contracts/python/provider_contracts/generated
COPY --from=codegen /repo/packages/shared-types/python/shared_types/generated packages/shared-types/python/shared_types/generated
RUN uv sync --no-dev --package standalone-runtime

FROM base AS runner
ENV PATH="/repo/.venv/bin:$PATH"
COPY --from=builder /repo /repo
WORKDIR /bundle
EXPOSE 8080
# `serve`'s own pre-validation (cli.py's cmd_serve) already fails the
# container fast on a broken bundle before uvicorn binds; this HEALTHCHECK
# additionally catches the "started but the process later wedged" case.
# `python` (not `python3`) resolves inside /repo/.venv, added to PATH above.
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=5 \
  CMD python -c "import urllib.request as u; u.urlopen('http://localhost:8080/health', timeout=2)" || exit 1
ENTRYPOINT ["bot-genesis-run"]
# Default: serve the mounted bundle (API + webchat) on :8080. Override the
# command for one-shot `validate`/`run` invocations (see
# docker-compose.bundle.yml).
CMD ["serve", "/bundle", "--host", "0.0.0.0", "--port", "8080"]
