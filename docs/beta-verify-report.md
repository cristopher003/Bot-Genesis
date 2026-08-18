# Beta verify report — Fase 6

**Fecha:** 2026-08-01  
**Criterio:** matriz mínima de cierre beta (no observabilidad enterprise).

## Resultado global: PASS

La beta determinista multicanal (API + webchat + WhatsApp Cloud API) cumple los escenarios MUST
ejercitados abajo. Limitaciones conocidas listadas al final.

## Matriz de escenarios

| Escenario | Evidencia | Resultado |
|-----------|-----------|-----------|
| Validate bundle ejemplo | `bot-genesis-run validate examples/exported-bot` | PASS |
| Serve + `/health` + `/run` + webchat | `./scripts/beta-smoke.sh` | PASS |
| Deploy pack sidecars (compose, `.env.example`, README) | `scripts/check-deploy-pack.mjs` | PASS |
| Flujo lineal chat success | `test_beta_gate.py` + `test_server.py` | PASS |
| Fail-closed env faltante | `test_beta_gate.py` / loader | PASS |
| WhatsApp verify + firma + dedup | `test_beta_gate.py` + `test_whatsapp_webhook.py` | PASS |
| Compatibilidad lectura 2026-01 | suite flow-schema / executor / example bundle | PASS |
| Drafts Studio (unit) | `@bot-genesis/control-plane-api` `bot-drafts.service.spec` | PASS |
| Export-import + deploy pack unit | `@bot-genesis/export-import` 33 tests | PASS |

## Suites ejecutadas (esta verificación)

| Suite | Resultado |
|-------|-----------|
| `uv run pytest apps/standalone-runtime/tests packages/flow-executor/tests packages/flow-schema/tests` | **288 passed** |
| `uv run pytest apps/standalone-runtime/tests/test_beta_gate.py` | **7 passed** |
| `pnpm --filter @bot-genesis/flow-schema test` | **44 passed** |
| `pnpm --filter @bot-genesis/export-import test` | **33 passed** |
| `pnpm --filter @bot-genesis/control-plane-api test` | **112 passed** |
| `pnpm --filter @bot-genesis/studio-web test` | **37 passed** |
| `./scripts/beta-smoke.sh` | **PASSED** |
| Smoke Docker `compose up` imagen publicada | **NO EJECUTADO** (imagen GHCR puede no existir; build local documentado en runbook) |

## Cómo reproducir

```bash
# Python core + beta gate
uv run pytest apps/standalone-runtime/tests packages/flow-executor/tests packages/flow-schema/tests -q

# Smoke HTTP real (uvicorn local)
pnpm beta:smoke   # o: bash ./scripts/beta-smoke.sh

# Node packs clave
pnpm --filter @bot-genesis/export-import --filter @bot-genesis/control-plane-api test
```

## Limitaciones conocidas (fuera de beta / no bloqueantes)

- Sin `merge` / `delay` / loops / agentes ReAct / memoria larga.
- Sin Messenger / Instagram / voz.
- Smoke Docker de imagen limpia no automatizado aquí (runbook: build local + `docker compose up`).
- Épicas 7/8 (OTel enterprise, release train) aplazadas a propósito.

## Artefactos

- Smoke: `scripts/beta-smoke.sh`, `scripts/check-deploy-pack.mjs`
- Contratos: `apps/standalone-runtime/tests/test_beta_gate.py`
- Runbook: `docs/runbooks/standalone-deploy.md`
- Roadmap con estado: `docs/roadmap-beta-estable.md`
