# Verify report: await-external

**Fecha:** 2026-08-06  
**Resultado:** PASS

## Evidencia

| Suite | Resultado |
|-------|-----------|
| flow-executor `test_nodes_await_external` + `test_sessions` | PASS |
| shared-types vitest + pytest validators | PASS |
| node-definitions vitest | PASS |
| flow-schema `validators.test.ts` | PASS |
| standalone-runtime `test_await_external.py` | PASS (waiting → resume) |

## Criterios

- [x] `await_external` marca `_awaitExternal` + token/reason
- [x] Wire `status: waiting` + `awaitExternal`
- [x] Resume vía `/run` con variables JSON (`externalResult`)
- [x] WhatsApp trata `waiting` como respuesta entregable
- [x] Studio form + playground muestran waiting / await metadata
