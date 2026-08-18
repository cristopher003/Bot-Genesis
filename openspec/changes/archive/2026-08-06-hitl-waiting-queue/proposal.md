# Proposal: hitl-waiting-queue

## Intent

Permitir a un operador ver y reanudar **varias** sesiones en espera HITL
(`status: waiting` / `_awaitExternal: true`), no solo la del playground actual.

## Scope

### In

- `SessionStore.list_waiting(scope_key)` (SQLite + Postgres)
- `GET /sessions/waiting?scopeKey=` en runtime-api
- `GET /sessions/waiting` en standalone (scope = manifest.botId)
- CP: `GET /bots/:botId/draft/waiting-sessions` (scope `{botId}:0.0.0`)
- Studio: panel cola + seleccionar sesión → Resume existente
- Docs + tests

### Out

- Asignación / claim de agentes, roles HITL, CRM
- Alias `/resume`, cambios al nodo `await_external`
- Cola Redis, notificaciones push, WA agent UI dedicada
- Multi-env CP

## Impacted Areas

- `hitl-waiting-queue` (nuevo)
- `studio-web`, `control-plane-crud`, `standalone-deployable-app` (deltas)

## Approach

Listar filas del store con `_awaitExternal === true` (boolean), exponer
metadata (sessionId, reason, token, nodeId?, updatedAt) sin variables
completas. Resume reutiliza draft/run.

## Rollback

Quitar endpoints + UI de cola; `list_waiting` puede quedar no-usado.

## Success Criteria

- [x] Tras N sesiones waiting en el mismo scope, la API lista N ítems
- [x] Studio puede seleccionar otra sesión y Resume con ese sessionId
- [x] Standalone lista waiting del bot exportado
- [x] Roadmap/manual actualizados
