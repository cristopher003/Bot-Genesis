# Design: multi-turn-sessions

## Product constraints (non-negotiable)

- Capacidad **horizontal**: no asumir dominio (reclutamiento, ventas, soporte…) ni
  un único canal. Ver [`docs/product-vision.md`](../../../docs/product-vision.md).
- Camino de referencia de diseño/pruebas: Studio playground + standalone `POST /run`.
- Adaptadores de canal (webchat, WhatsApp, futuros) solo aportan `sessionId` + texto;
  no definen la semántica de sesión.

## Technical Approach

Persistir el mapa `variables` del `FlowState` entre invocaciones que comparten
`sessionId`, sin alterar el compilador LangGraph ni introducir nodos de espera.

El autor modela un diálogo multi-paso en el lienzo (cualquier dominio), por ejemplo:

1. Entrada → `switch`/`if_else` sobre `variables.step` (u otra clave; ausencia = inicio).
2. Cada rama responde y hace `set_variable` del siguiente estado.
3. Opcionalmente `set_variable` `_endSession` = `true` para cerrar.

Casos ilustrativos (no exhaustivos ni exclusivos): menú FAQ, encuesta, onboarding,
cotización guiada, triaje de soporte, consulta de pedido. Un bot de reclutamiento
por WhatsApp es **un** ejemplo posible, no el objetivo de diseño.

La plataforma solo garantiza: load → execute → save/delete.

## Architecture Decisions

| Decisión | Elección | Razón |
|---|---|---|
| Modelo de pasos | Convención documentada `variables.step` (autor puede usar otras claves) | Cero schema Canvas nuevo; reutiliza branching beta; dominio-agnóstico |
| Nodo `await_input` | No en esta épica | El turno ya termina en `chat_output`; el “await” es el siguiente mensaje del canal |
| Cierre de sesión | Variable reservada `_endSession: true` | Evita bump FlowIR 2026-03; documentada y testeable |
| Opt-in export | `manifest.session.enabled` | Bundles legacy siguen stateless |
| Draft hosted | Persistir si hay `sessionId` | Playground siempre multi-turno sin exigir manifest en draft |
| Standalone store | SQLite archivo en state dir | Paridad con idempotencia WhatsApp; ADR-0002 sin Postgres |
| Hosted store | Tabla Postgres `conversation_sessions` | Mismo DB que CP/runtime ya usan |
| Secrets | Nunca persistir `secretOverlay` | ADR-0009 |
| Fallo de store | Fail-closed si sesión required/enabled | Evita bots “a medias” que pierden el paso |
| `ExecutionResult.variables` | Campo nuevo additive | Playground e inspecciones sin side-channel |

## Manifest contract

```json
"session": {
  "enabled": true,
  "ttlSeconds": 86400
}
```

- `enabled` (boolean, required if `session` present).
- `ttlSeconds` (integer, min 60, max 2592000 / 30d). Default de implementación: `86400` si se omite al persistir con enabled.
- `additionalProperties: false` en el objeto `session`.
- SchemaVersion del manifest permanece `2026-01` (campo aditivo opcional).

## Scope key

| Contexto | `scopeKey` |
|---|---|
| Standalone bundle | `manifest.botId` |
| Hosted version run | `{flowId}:{version}` |
| Hosted draft run | `draft:{botId}` |

Clave primaria lógica: `(scopeKey, sessionId)`.

## SessionStore API

```python
class SessionStore(Protocol):
    def load(self, scope_key: str, session_id: str) -> dict[str, JSONValue] | None: ...
    def save(self, scope_key: str, session_id: str, variables: dict[str, JSONValue], *, ttl_seconds: int) -> None: ...
    def delete(self, scope_key: str, session_id: str) -> None: ...
```

- `load`: si expiró → tratar como miss y borrar fila (purge perezoso).
- `save`: upsert + `expires_at = now + ttl`.
- `delete`: idempotente.
- Implementaciones: `SqliteSessionStore`, `PostgresSessionStore`.

## Execution wiring

```mermaid
sequenceDiagram
  participant Client
  participant Runtime
  participant Store as SessionStore
  participant Exec as flow_executor

  Client->>Runtime: run(sessionId, text, variables?)
  alt session active
    Runtime->>Store: load(scopeKey, sessionId)
    Store-->>Runtime: storedVars or empty
    Runtime->>Runtime: merge(stored, request.variables)
  end
  Runtime->>Exec: execute(hydrated)
  Exec-->>Runtime: status, output, variables
  alt success and session active
    alt variables._endSession is true
      Runtime->>Store: delete(...)
    else
      Runtime->>Store: save(..., ttl)
    end
  end
  Runtime-->>Client: RunResult(+ variables)
```

### Merge rules

1. Start from `{}`.
2. Apply stored variables (if any).
3. Apply request `variables` (string map hoy en RunRequest — coerce valores string; claves pisan store).
4. Grafo produce `variables` finales (JSONValue).
5. Strip claves internas no persistibles si se definen más adelante; hoy se persiste el mapa completo excepto que `_endSession` true implica delete (no save del mapa cerrado).

### When is session “active”?

- **Standalone:** `manifest.session.enabled === true` y hay `sessionId` (siempre hay uno resuelto).
- **Hosted `/run`:** (`sessionId` presente en request) AND (`manifest.session.enabled` si el bundle/manifest viaja — drafts sin manifest: active si `sessionId` enviado por CP).
- Si no active: comportamiento actual (stateless).

## Modules and Files

| Área | Archivos previstos |
|---|---|
| Schema | `packages/flow-schema/schemas/manifest.schema.json` + codegen |
| Executor | `packages/flow-executor/.../executor.py` (`variables` en resultado); `sessions.py` (protocol + merge + sqlite opcional) |
| Shared types | `packages/shared-types/schemas/run-result.schema.json` → `variables` object JSON |
| Runtime API | `apps/runtime-api/app/sessions/`; cableado en `app/api/run.py`; migración SQL o ensure-table al boot |
| Standalone | `apps/standalone-runtime/.../sessions.py`; `execution.py` / `server.py` |
| CP | `bot-drafts.service.ts` — forward `sessionId`; endpoint clear opcional `DELETE .../sessions/:id` o vía run flag |
| Studio | `page.tsx` playground: state `sessionId`, botón nueva conversación, mostrar `result.variables` |
| Export | `derive-manifest` / validate round-trip `session` |
| Example | `examples/multi-turn-menu/` (menú genérico, no vertical de industria) + README |
| Docs | `docs/product-vision.md`, `docs/manual-usuario.md`, `docs/roadmap-beta-estable.md` |

## Postgres sketch

```sql
CREATE TABLE IF NOT EXISTS conversation_sessions (
  scope_key TEXT NOT NULL,
  session_id TEXT NOT NULL,
  variables JSONB NOT NULL DEFAULT '{}',
  expires_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (scope_key, session_id)
);
CREATE INDEX IF NOT EXISTS conversation_sessions_expires_at_idx
  ON conversation_sessions (expires_at);
```

Ownership: tabla leída/escrita por **runtime-api** (no CP), usando `DATABASE_URL` del runtime.
Si runtime hoy no migra Drizzle, `CREATE TABLE IF NOT EXISTS` al startup es aceptable para esta épica (documentar en tasks).

## SQLite sketch

Tabla análoga en `{STATE_DIR}/.conversation_sessions.sqlite3` (env `SESSION_STATE_DIR` o reutilizar directorio de estado WhatsApp).

## Studio UX

- Al montar playground: `sessionId = crypto.randomUUID()`.
- Cada `runDraft(botId, text, { sessionId })`.
- “Nueva conversación”: nuevo UUID; opcional `clearSession` al backend.
- Panel resultado: mostrar `variables` (pretty JSON) además de texto/traces.

## Rollout and Rollback

1. Schemas additive + stores detrás de flag/enabled.
2. Runtime/standalone cableado.
3. Studio playground.
4. Ejemplo + docs.

Rollback: `enabled: false` o deploy previo; tabla Postgres puede quedar vacía sin daño.

## Testing Strategy

- Unit: merge rules, TTL expiry, `_endSession` delete, sqlite round-trip.
- Integration runtime: dos `/run` mismo sessionId → step avanza; sin session → no avanza.
- Standalone: mismo con bundle `session.enabled`.
- Studio: test cliente `runDraft` envía sessionId; UI reset genera id nuevo.
- Negativo: store down con enabled → error, no success silencioso.
- No red a Meta/Redis.
