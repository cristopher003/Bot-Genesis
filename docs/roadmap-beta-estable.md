# Roadmap vigente hacia la beta estable

Este documento reemplaza al backlog del paquete de arranque como fuente vigente de
prioridades. La arquitectura permanece **export-first**: una versión publicada debe
producir el mismo resultado en la plataforma y en el runtime standalone.

**Visión de producto:** Bot Genesis es una herramienta general para crear bots
simples y flujos comerciales complejos, en varios canales y dominios. Los casos
concretos (p. ej. WhatsApp o un bot de reclutamiento) son ejemplos, no el techo
del producto. Principios: [`docs/product-vision.md`](./product-vision.md).

## Decisiones de alcance

- La beta será **determinista** antes que amplia: contratos versionados, estado y rutas
  explícitas, llamadas HTTP reproducibles y errores fail-closed.
- Los canales base serán **API + webchat** sobre el artefacto standalone desplegable.
- El primer canal externo será **WhatsApp Cloud API**. Otros proveedores y telefonía
  quedan fuera de la beta.
- Las versiones publicadas siguen inmutables; Studio podrá trabajar y probar un borrador
  sin crear versiones intermedias.
- La calidad mínima no es una fase final: cada fase incluye contratos, pruebas de sus
  escenarios, lint/typecheck/build aplicables, documentación y rollback.
- La observabilidad mínima existente (trace ID, spans y logs estructurados) se conserva.
  Paneles enterprise, SLO, alertas, retención avanzada y un proceso formal de release
  pertenecen a post-beta.

## Fases

### Fase 0 — Baseline y SDD

**Objetivo:** alinear documentación y dividir cambios grandes antes de implementar.

- Mantener este roadmap y el quickstart raíz.
- Sustituir el umbrella `logic-control-nodes` por changes independientes.
- Completar el SDD de `studio-draft-playground-ux`.

**Salida:** changes con proposal, specs, design, tasks, módulos afectados y rollback.

**Calidad mínima:** OpenSpec usa RFC 2119 y Given/When/Then; ninguna tarea de feature se
inicia con decisiones de contrato abiertas.

### Fase 1 — Estado y branching deterministas

**Change:** `openspec/changes/state-and-branching/`

- Estado tipado y actualizaciones deterministas.
- `if_else`, `switch`, `set_variable`, `delay` y `merge` con rutas/barriers explícitos.
- Evolución versionada de Canvas/FlowIR sin convertir automáticamente flujos previos.

**Calidad mínima:** fixtures válidos/inválidos, pruebas schema→compiler→runtime,
compatibilidad de lectura y rollback por versión de contrato.

### Fase 2 — HTTP tools deterministas

**Change:** `openspec/changes/deterministic-http-tools/`

- Plantillas y extracción de resultados con semántica definida.
- Timeout, errores, límites y política de red explícitos.
- Misma entrada/configuración produce la misma solicitud normalizada.

**Calidad mínima:** transportes fake, pruebas negativas sin red real, redacción de
secretos y compatibilidad de bundles.

### Fase 3 — Aplicación standalone desplegable

**Change:** `openspec/changes/standalone-deployable-app/`

- Convertir el runtime de bundle existente en una aplicación desplegable.
- Exponer API y webchat como canales de beta.
- Health/readiness, configuración por entorno y operación sin Control Plane.

**Calidad mínima:** smoke de imagen limpia, contrato API, webchat contra la misma API,
paridad hosted/standalone y procedimiento de rollback de imagen.

### Fase 4 — Studio draft y playground

**Change:** `openspec/changes/studio-draft-playground-ux/`

- Working copy separada de `BotVersion`.
- Ejecución de draft org-scoped sin hacerlo exportable.
- Respuesta legible; JSON y `traceId` quedan como detalle técnico.

**Calidad mínima:** aislamiento organizacional, inmutabilidad de versiones, pruebas de
errores y publicación explícita.

### Fase 5 — Canal WhatsApp

**Change:** `openspec/changes/whatsapp-channel/`

- Integración inicial exclusiva con WhatsApp Cloud API.
- Verificación y firma de webhooks, deduplicación, correlación de sesión y envío de texto.
- El canal adapta mensajes al contrato de ejecución; no introduce semántica propia al flujo.

**Calidad mínima:** fixtures firmados, idempotencia, retries acotados, secretos por nombre,
pruebas contractuales sin llamar a Meta y rollback deshabilitando el adaptador.

### Fase 6 — Cierre de beta

- Recorrido API, webchat y WhatsApp sobre bundles compatibles.
- Matriz de escenarios OpenSpec y documentación de limitaciones conocidas.
- Validación de instalación limpia, export/import y recuperación/rollback por fase.

**Criterio de salida:** la beta no se declara estable con escenarios MUST incumplidos,
secretos en artefactos, divergencia hosted/standalone o canales sin idempotencia.

## Post-beta

### Siguiente épica priorizada — sesiones multi-turno (núcleo horizontal)

**Change:** [`openspec/changes/multi-turn-sessions/`](../openspec/changes/multi-turn-sessions/)  
**Estado:** implementado (núcleo). Ver `openspec/changes/multi-turn-sessions/` y
`examples/multi-turn-menu/`.

Objetivo: capacidad horizontal de memoria entre turnos (`variables` + `sessionId`) para
que Studio draft cubra desde menús/encuestas/onboarding hasta flujos comerciales
multi-paso, **independiente del canal y del dominio**. WhatsApp/reclutamiento pueden
aparecer como ejemplo, no como alcance. Fuera de esta épica: UI rica de un canal,
documentos/CV, Redis/colas, `await_input` / merge / delay.

### Backlog post-beta ordenado (prioridad)

Tras multi-turno, el orden de ejecución es:

| # | Change | Objetivo |
|---|--------|----------|
| 1 | [`text-response-node`](../openspec/changes/text-response-node/) | **DONE** — texto fijo / plantillas sin LLM |
| 2 | [`delay-merge-nodes`](../openspec/changes/delay-merge-nodes/) | **DONE** — `delay` + `fork` + `merge` |
| 3 | [`loops-subflows`](../openspec/changes/loops-subflows/) | **DONE** — `loop` + `subflow` inline |
| 4 | [`rich-channel-messages`](../openspec/changes/rich-channel-messages/) | **DONE** — `channel_response` + WA interactive/media (verify PASS) |
| 5 | [`document-attachments-input`](../openspec/changes/document-attachments-input/) | **DONE** — `input.attachments` + WA media inbound (verify PASS) |

Casos de prueba manual: [`docs/casos-uso-post-beta.md`](./casos-uso-post-beta.md).

**North-star de paridad:** exportar apps con experiencia comercial compleja
(caso de estrés Talent). Criterios: [`docs/criterios-paridad-comercial.md`](./criterios-paridad-comercial.md).  
Ejemplo: [`examples/commercial-recruitment-lite/`](../examples/commercial-recruitment-lite/).

**Aplazado explícitamente:** nodo SQL/`db_query` (hoy: `http_tool` → backend propio).

### Backlog horizontal hacia paridad comercial (post 1–5)

| # | Capacidad | Objetivo (multi-dominio) |
|---|-----------|--------------------------|
| 6 | [`commercial-sessions`](../openspec/changes/archive/2026-08-06-commercial-sessions/) | **DONE** — idle timeout + maxVariablesBytes |
| 7 | [`http-tools-robust`](../openspec/changes/archive/2026-08-06-http-tools-robust/) | **DONE** — retry por nodo + `errorPolicy.continue` |
| 8 | [`playground-attachments`](../openspec/changes/archive/2026-08-06-playground-attachments/) | **DONE** — metadata en draft/run sin subir bytes |
| 9 | [`await-external`](../openspec/changes/archive/2026-08-06-await-external/) | **DONE** — `await_external` + `status: waiting` + resume vía `/run` |
| 10 | [`export-observability`](../openspec/changes/archive/2026-08-06-export-observability/) | **DONE** — OTel serve + `/ready` + logs/métricas + deploy pack |
| 11 | [`node-plugins`](../openspec/changes/archive/2026-08-06-node-plugins/) | **DONE** — plugins firmados (HMAC) en standalone; sin verticales en core |

### Backlog post-núcleo (después de 1–11) — orden de ejecución

| # | Change | Objetivo |
|---|--------|----------|
| 12 | [`post-nucleus-hardening`](../openspec/changes/archive/2026-08-06-post-nucleus-hardening/) | **DONE** — archive SDD 6–11, visión/roadmap, regresión |
| 13 | [`studio-plugin-palette`](../openspec/changes/archive/2026-08-06-studio-plugin-palette/) | **DONE** — paleta + compile vía catálogo CP; execute en standalone |
| 14 | [`plugin-ed25519`](../openspec/changes/archive/2026-08-06-plugin-ed25519/) | **DONE** — Ed25519 + HMAC legacy; pubkey en runtime/CP |
| 15 | [`hitl-agent-console`](../openspec/changes/archive/2026-08-06-hitl-agent-console/) | **DONE** — panel Resume HITL en playground (sesión actual) |
| 16 | Épica 7 avanzada | Trazas gestionadas, dashboards, SLO/alertas |
| 17 | [`release-train`](../openspec/changes/archive/2026-08-06-release-train/) | **DONE (slice 1)** — VERSION/CHANGELOG, GHCR+SBOM, runbook promoción |
| 18 | [`hitl-waiting-queue`](../openspec/changes/archive/2026-08-06-hitl-waiting-queue/) | **DONE** — cola multi-sesión HITL (list_waiting + Studio) |
| 19 | [`rag-knowledge-base`](../openspec/changes/rag-knowledge-base/) | **DONE (MVP hosted)** — KB + pgvector + `rag_retrieve` |

**Criterio multi-dominio:** reclutamiento = `commercial-recruitment-lite`;  
FAQ/soporte/menú = `multi-turn-menu`.

### Otras líneas (no sustituyen 13–15)

- Más canales, voz/telefonía enterprise, evaluación avanzada.
- OCR/object storage de adjuntos (sigue fuera del runtime).
- Nudges de inactividad.

## Orden de ejecución

`state-and-branching` → `deterministic-http-tools` →
`standalone-deployable-app` → `studio-draft-playground-ux` →
`whatsapp-channel` → cierre de beta.

Cada change puede refinar tareas, pero no ampliar el alcance de beta sin actualizar este
roadmap y registrar la decisión.

## Estado de implementación (2026-08-01)

| Fase / change | Estado |
|---------------|--------|
| Fase 0 — roadmap + SDD | **DONE** |
| Fase 1 — `state-and-branching` (`set_variable` / `if_else` / `switch`) | **DONE** (sin merge/delay/loops) |
| Fase 2 — `deterministic-http-tools` | **DONE** |
| Fase 3 — `standalone-deployable-app` | **DONE** |
| Fase 4 — `studio-draft-playground-ux` | **DONE** |
| Fase 5 — `whatsapp-channel` | **DONE** |
| Fase 6 — cierre beta (smoke + matriz) | **DONE** — ver `docs/beta-verify-report.md` |

### Dentro de beta (entregado)

- FlowIR 2026-02 con variables JSON y branching determinista.
- HTTP tools con plantillas, auth por env, mappings y SSRF fail-closed.
- Drafts Studio + playground legible + publish a versión inmutable.
- Standalone `bot-genesis-run serve` (API + webchat) + deploy pack Compose.
- WhatsApp Cloud API en el standalone (firma, dedup SQLite, envío texto).

### Fuera de beta (explícito) — actualizado post 1–11

- Núcleo comercial horizontal **1–11 entregado** (ver tablas arriba).
- Pendiente post-núcleo: 13–17 (Studio plugins, Ed25519, HITL UI, Épicas 7–8).
- `db_query` / SQL en core: aplazado (usar `http_tool`).
- ReAct / memoria semántica de largo plazo.
- Streaming, voz/telefonía, Messenger / Instagram.
- Gateway central de canales (los webhooks viven en cada app exportada).
- OCR/scoring dentro del runtime.
