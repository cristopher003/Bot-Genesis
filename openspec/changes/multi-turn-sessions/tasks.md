# Tasks: multi-turn-sessions

> Implementación **aprobada e implementada** (núcleo). Ver `verify-report.md`.
>
> Orientación de producto: capacidad horizontal para muchos tipos de bots (simples y
> comerciales). No implementar ni documentar como feature “solo WhatsApp” o “solo
> reclutamiento”. Ver `docs/product-vision.md` y el framing en `proposal.md`.

## Phase 1: Contracts and schema

- [ ] 1.1 Añadir `session` opcional a `packages/flow-schema/schemas/manifest.schema.json` (`enabled`, `ttlSeconds`).
- [ ] 1.2 Regenerar codegen TS/Python del manifest; ajustar validators/tests Ajv.
- [ ] 1.3 Extender `run-result.schema.json` con `variables` opcional (objeto JSON); codegen shared-types.
- [ ] 1.4 Actualizar `export-import` validate/round-trip para `manifest.session`.

## Phase 2: Executor surface

- [ ] 2.1 Añadir `variables` a `ExecutionResult` en `flow_executor/executor.py` (success + error con estado).
- [ ] 2.2 Helpers `merge_session_variables(stored, request)` + detección `_endSession`.
- [ ] 2.3 Tests unitarios executor/helpers (sin store).

## Phase 3: Session stores

- [ ] 3.1 Protocolo `SessionStore` + `SqliteSessionStore` (TTL, lazy purge, delete idempotente).
- [ ] 3.2 `PostgresSessionStore` en `runtime-api` + ensure-table/migración al boot.
- [ ] 3.3 Tests sqlite + postgres (o fake) para load/save/expiry/scope isolation.

## Phase 4: Runtime wiring

- [ ] 4.1 Cablear hydrate/persist/delete en `apps/runtime-api/app/api/run.py` (scopeKey draft vs version).
- [ ] 4.2 Propagar `RunResult.variables` desde `ExecutionResult`.
- [ ] 4.3 Fail-closed si store falla con sesión activa.
- [ ] 4.4 Control Plane: `runDraft` acepta y reenvía `sessionId`; clear opcional documentado.

## Phase 5: Standalone wiring

- [ ] 5.1 Integrar SQLite store en `run_bundle` / server `/run` cuando `manifest.session.enabled`.
- [ ] 5.2 WhatsApp worker: mismo hydrate/persist vía `run_bundle` (sessionId ya derivado).
- [ ] 5.3 Documentar `SESSION_STATE_DIR` / path del archivo en deploy pack README si aplica.
- [ ] 5.4 Tests standalone multi-turno + bundle sin session = stateless.

## Phase 6: Studio playground

- [ ] 6.1 Estado `sessionId` en editor; enviarlo en `runDraft`.
- [ ] 6.2 Botón “Nueva conversación” (nuevo id ± clear).
- [ ] 6.3 Mostrar `variables` en panel de resultado.
- [ ] 6.4 Tests vitest cliente/UI actualizados.

## Phase 7: Example and docs

- [ ] 7.1 Ejemplo `examples/multi-turn-menu/` genérico (menú → ramas A/B → menú / `_endSession`); README cita 2–3 dominios de uso distintos.
- [ ] 7.2 Actualizar `docs/manual-usuario.md` + alinear con `docs/product-vision.md` (sesión horizontal, no vertical).
- [ ] 7.3 Verificar enlace roadmap ↔ change ↔ product-vision.

## Phase 8: Quality gate

- [ ] 8.1 Recorrido E2E: 3 turnos draft (API o test integración) + standalone smoke.
- [ ] 8.2 Lint/typecheck/tests afectados en verde.
- [ ] 8.3 `openspec/changes/multi-turn-sessions/verify-report.md` al cerrar implementación.
