# Proposal: multi-turn-sessions

## Product framing

Bot Genesis es una **herramienta general** para bots simples y flujos comerciales
complejos, en **múltiples canales y dominios**. WhatsApp y el bot de reclutamiento
son solo ejemplos de uso — no el producto. Ver
[`docs/product-vision.md`](../../../docs/product-vision.md).

Esta change entrega una capacidad **horizontal**: memoria de conversación entre
turnos. Sirve igual para menús, encuestas, onboarding, cotización, soporte o
cualquier dominio que el autor modele en el lienzo.

## Intent

Permitir que un autor construya en **Studio draft** bots conversacionales
**multi-paso** (menú → rama → siguiente turno; formularios guiados; triaje; etc.)
sin Redis, colas ni media, y sin acoplar el flujo a un canal concreto.

Hoy cada ejecución es stateless: `variables` viven solo dentro de un turno. El
`sessionId` correlaciona trazas (p. ej. WhatsApp lo deriva) pero **no** rehidrata
estado. Sin persistencia de variables entre turnos, no se puede modelar una
máquina de pasos con `switch`/`if_else` sobre `variables.step` (u otras claves
que el autor elija).

Esta change añade el **núcleo de sesión**: persistir `variables` JSON entre turnos
con el mismo `sessionId`, en hosted (playground/draft/`/run`) y standalone
(API/webchat y cualquier adaptador que reutilice `sessionId`), con TTL y clear
explícito.

## Scope

### In Scope

- Política de sesión en manifest: `session: { enabled, ttlSeconds }`.
- Session store: SQLite en standalone; Postgres en `runtime-api` (playground/hosted).
- Hydrate `variables` antes de `execute`; persistir tras `status: success`; borrar en clear/end.
- Convención de autoría (agnóstica de dominio/canal): router en lienzo con
  `set_variable` + `switch`/`if_else` sobre claves de `variables` (p. ej. `step`).
- Cierre de conversación vía variable reservada `_endSession: true` (sin nodo FlowIR nuevo).
- Studio playground: `sessionId` estable entre envíos + “Nueva conversación”.
- Exponer `variables` resultantes en la respuesta de ejecución (para inspección en playground).
- Al menos un **ejemplo genérico** multi-paso (menú/ramos) + mención de otros dominios
  en docs; el ejemplo NO define el alcance del producto.
- Pruebas contractuales: 3 turnos draft, TTL, clear, standalone con mismo `sessionId`
  (vía API; WhatsApp texto solo como canal opcional que ya reutiliza `sessionId`).

### Out of Scope

- Verticales de industria empaquetados (reclutamiento, e-commerce, etc.) como producto.
- Listas/botones interactivos de un canal concreto, documentos/CV, STT/TTS como canal.
- Redis, RabbitMQ, monitor de inactividad proactivo.
- Nodos `await_input`, `merge`, `delay`, loops, agentes ReAct, memoria semántica.
- Gateway central de canales; checkpoints LangGraph nativos.

## Capabilities

### New Capabilities

- `multi-turn-sessions`: persistencia de variables de conversación por `sessionId`.

### Modified Capabilities

- `run-endpoint`: hydrate/persist cuando la sesión está habilitada; devolver `variables` en resultado.
- `flow-execution`: `ExecutionResult` incluye `variables` finales; no cambia semántica intra-turno.
- `standalone-deployable-app`: store SQLite + cableado en `run_bundle` / `/run`
  (y canales que ya pasen `sessionId`, p. ej. WhatsApp texto).
- `studio-web`: playground multi-turno + reset + inspección de variables.
- `export-import-bundle`: manifest acepta y serializa `session`.

## Approach

1. Opt-in por `manifest.session.enabled` en bundles exportados. Drafts hosted: sesión
   habilitada cuando el cliente envía `sessionId` (playground siempre lo envía).
2. Clave de store: `(scopeKey, sessionId)` donde `scopeKey` es `botId` (standalone) o
   `flowId` (+ versión o `draft:{botId}` en hosted — detalle en design).
3. Merge: variables del request sobrescriben claves homónimas cargadas del store
   (request gana); el grafo escribe el estado final a persistir.
4. Si tras éxito `variables._endSession === true`, el runtime MUST `delete` la sesión
   (no rehidratar en el siguiente mensaje).
5. Fallos de store en camino crítico: fail-closed con `status: error` legible (no
   ejecutar a ciegas como si fuera stateless cuando `enabled`).
6. Diseño y tests MUST validar el camino **API/playground** como primario; un canal
   concreto (WhatsApp) es regresión opcional de correlación de `sessionId`, no el
   requisito que define la épica.

## Affected Areas

| Módulo | Cambio |
|---|---|
| `packages/flow-schema` | `manifest.session` en schema + codegen |
| `packages/flow-executor` | `ExecutionResult.variables`; helpers de merge sesión |
| `packages/shared-types` | `RunResult.variables` (JSON) opcional |
| `apps/runtime-api` | Postgres store + hydrate/persist en `/run` |
| `apps/standalone-runtime` | SQLite store + `run_bundle` / server |
| `apps/control-plane-api` | pasar `sessionId` en draft-run; opcional clear |
| `apps/studio-web` | playground multi-turno |
| `packages/export-import` | round-trip `session` |
| `examples/` + `docs/` | menú multi-paso + manual |

## Risks

- Contaminación de sesión entre bots si la clave omite `botId`/`flowId`.
- Variables con secretos en store: MUST NOT persistir `secretOverlay`; solo `variables` del grafo.
- TTL no purgado: crecimiento de disco/DB — purge perezoso en load + job documentado.
- Cambio de forma de `RunResult`: consumidores deben tolerar campo nuevo (additive).

## Rollback Plan

- Deshabilitar `manifest.session.enabled` o dejar de enviar `sessionId` en playground.
- Redeploy runtime/standalone sin store: comportamiento vuelve a stateless.
- Migración Postgres es aditiva (`conversation_sessions`); rollback no borra datos.

## Dependencies

- Beta estable con drafts, branching (`set_variable`/`switch`/`if_else`), standalone
  (API/webchat) y contrato `/run` con `sessionId`.
- Postgres del stack hosted; filesystem escribible en standalone (`STATE_DIR` o equivalente).

## Success Criteria

- [ ] Turno 1 guarda estado en `variables`; turno 2 con mismo `sessionId` entra a la rama correcta (draft playground + standalone `/run`).
- [ ] “Nueva conversación” no reutiliza variables previas.
- [ ] `_endSession: true` elimina la sesión.
- [ ] Bundle sin `session.enabled` permanece stateless.
- [ ] CI verde con tests de store y recorrido multi-turno **sin depender de un canal vertical** (sin Redis/Meta obligatorios).
- [ ] Docs y ejemplo presentan la sesión como capacidad general, no como feature de WhatsApp/reclutamiento.
