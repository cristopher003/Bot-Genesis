# Exploration: hitl-waiting-queue

## Exploration: hitl-waiting-queue

### Current State

`await_external` persiste `_awaitExternal: true` (+ reason/token) en
`SessionStore` (SQLite/Postgres). Wire `status: waiting`. Resume = mismo
`sessionId` + variables vía `POST /run` / draft/run.

Studio tiene panel Resume solo para la **sesión playground actual**.
`SessionStore` no tiene `list`; no hay GET de esperas. Out of scope de
`hitl-agent-console`.

### Affected Areas

- `flow_executor.sessions` (Protocol + Sqlite + list_waiting)
- `runtime-api` PostgresSessionStore + `GET /sessions/waiting`
- `standalone-runtime` GET waiting (scope = botId)
- CP proxy `GET /bots/:botId/draft/waiting-sessions`
- Studio inbox + reuso Resume
- docs/roadmap/manual

### Approaches

1. **Solo inbox en memoria del tab** — Low, no ve otras sesiones/WA.
2. **list_waiting en store + GET runtime + proxy CP + cola Studio** — Med.
3. **Cola con claim/roles/Redis** — High, prematuro.

### Recommendation

**Approach 2.** Sin asignación de agentes, sin `/resume` alias, sin CRM.

### Risks

Scan JSON sin índice waiting; scopes distintos hosted vs standalone;
PII si se listan variables (redactar); carreras al resumir.

### Ready for Proposal

Yes.
