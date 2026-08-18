# Tasks: org-secrets-vault

## Phase 1: SDD / contracts

- [x] 1.1 Extender `run-request.schema.json` con `secretOverlay` opcional y regenerar tipos TS/Python.
- [x] 1.2 Specs delta (domain-model, control-plane-crud, studio-web, provider-adapters, run-endpoint).

## Phase 2: Control-plane

- [x] 2.1 Schema Drizzle `organization_secrets` + migración generada.
- [x] 2.2 Crypto helper AES-GCM + módulo Nest CRUD `/organizations/me/secrets`.
- [x] 2.3 `BotVersionsService.run` adjunta `secretOverlay` descifrado.
- [x] 2.4 Tests unitarios (+ integración si aplica); `SECRETS_MASTER_KEY` en `.env.example` y compose.

## Phase 3: Runtime

- [x] 3.1 `contextvars` overlay en `resolve_secret` + helpers set/clear.
- [x] 3.2 `runtime-api` `/run` instala overlay en try/finally.
- [x] 3.3 Tests pytest de overlay vs env.

## Phase 4: Studio

- [x] 4.1 Cliente + página `/settings/secrets` + link en shell.
- [x] 4.2 Vitest de list/upsert/delete (sin valores en GET).

## Phase 5: Cierre

- [x] 5.1 Verify + archive + redeploy CP/runtime/studio.
