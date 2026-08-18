# Proposal: commercial-sessions

## Intent

Sesiones multi-turno aptas para bots comerciales largos: TTL absoluto,
timeout de **inactividad** independiente, límite de tamaño de variables, y
paridad básica de política en standalone (+ helpers compartidos).

## Scope

- `manifest.session.idleTimeoutSeconds` (opcional)
- `manifest.session.maxVariablesBytes` (opcional, default 65536)
- Sqlite (+ Postgres hosted): expirar por idle usando `updated_at`
- Fail-closed si el payload de variables supera el límite
- Docs + tests

## Out of Scope

- Redis / colas
- Nudges proactivos de inactividad
- Cambiar el modelo de sessionId de WhatsApp
