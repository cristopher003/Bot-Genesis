# Verify report: export-observability

**Fecha:** 2026-08-06  
**Resultado:** PASS

## Evidencia

| Suite | Resultado |
|-------|-----------|
| standalone-runtime `test_observability` + `test_server` | 15/15 |
| export-import `generate-deploy-pack.test.ts` | 8/8 |
| flow-executor `test_tracing.py` | 2/2 |

## Criterios

- [x] `serve` llama `init_observability` (endpoint vía env)
- [x] `GET /ready` → `{status:"ready"}`; Compose healthcheck usa `/ready`
- [x] `/run` log JSON con `traceId` / `sessionId` / `duration_ms`
- [x] Deploy pack documenta `OTEL_*` (nombres, sin secretos)
- [x] `log_event` incluye `trace_id` cuando hay span activo
