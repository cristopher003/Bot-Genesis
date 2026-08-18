# Tasks: Logic Control Nodes

> **Cerrado por división de alcance, sin implementación.** Esta lista se conserva como
> historial y MUST NOT ejecutarse. Las tareas vigentes están en `state-and-branching` y
> `deterministic-http-tools`; sus checklists empiezan sin asumir trabajo completado aquí.

## Phase 0: Contratos y fixtures
- [ ] 0.1 Definir fixtures `2026-02` válidos e inválidos para `if_else`, `set_variable`, `delay`, `switch` y `merge` en `packages/flow-schema/test/fixtures/logic-control/`.
- [ ] 0.2 Acordar y documentar el evaluador seguro de `condition`/`expression` y el alcance de salida de `merge` en `packages/flow-schema/src/control-expression.ts`.
- [ ] 0.3 Definir códigos y ubicaciones de diagnósticos para rutas, puertos, configuraciones y barriers en `packages/flow-schema/src/diagnostics.ts`.

## Phase 1: Schema e IR versionados
- [ ] 1.1 Extender `packages/flow-schema/schemas/canvas.schema.json` con nodos, configuraciones y puertos declarados de control, incluido `default` obligatorio y entradas de `merge`.
- [ ] 1.2 Extender `packages/flow-schema/schemas/flow.ir.schema.json` con revisión `2026-02`, `FlowEdge.semantics`, rutas etiquetadas y `MergeConfig.expectedInputs`/`mode: "all"`.
- [ ] 1.3 Actualizar `packages/flow-schema/src/canvas-compiler.ts` para emitir control explícito en `2026-02` y conservar FlowIR `2026-01` al leerlo.
- [ ] 1.4 Implementar en `packages/flow-schema/src/validators.ts` rechazos deterministas para fan-out/join implícito, rutas sin destino, etiquetas duplicadas, `switch` sin `default`, `merge` incompleto, delay inválido, conflicto de variables y ciclos.
- [ ] 1.5 Crear pruebas de schema/compilador en `packages/flow-schema/test/` que cubran fixtures válidos, rechazos y ausencia de conversión automática.

## Phase 2: Registro de definiciones
- [ ] 2.1 Añadir a `packages/node-definitions/src/index.ts` las definiciones y contratos de puertos de `if_else`, `set_variable`, `delay` y `merge`.
- [ ] 2.2 Añadir a `packages/node-definitions/src/index.ts` la definición de `switch` que materializa casos configurados y `default` como puertos estables.
- [ ] 2.3 Crear pruebas de contrato en `packages/node-definitions/test/control-nodes.test.ts` para puertos, configuración y restricciones de los cinco nodos.

## Phase 3: Runtime LangGraph y estado
- [ ] 3.1 Extender `packages/flow-executor/python/flow_executor/state.py` con `variables`, `route_tokens`, `merge_tokens` y reducers deterministas.
- [ ] 3.2 Crear `packages/flow-executor/python/flow_executor/nodes/control.py` con ejecutores aislados de decisión, actualización, espera, switch y registro de llegada al merge.
- [ ] 3.3 Actualizar `packages/flow-executor/python/flow_executor/nodes/__init__.py` para registrar los cinco ejecutores.
- [ ] 3.4 Actualizar `packages/flow-executor/python/flow_executor/compiler.py` para mapear `if_else`/`switch` a rutas condicionales y `merge` a barrier de todas las entradas.
- [ ] 3.5 Crear pruebas en `packages/flow-executor/python/tests/` para exclusividad de rutas, default, delay no bloqueante, reducers reproducibles y merge único ante duplicados.

## Phase 4: Studio y compatibilidad exportable
- [ ] 4.1 Actualizar `apps/studio-web/app/components/studio/StudioEditor.tsx` para palette, handles dinámicos de switch/merge y edición de configuración de control.
- [ ] 4.2 Conectar diagnósticos de `packages/flow-schema` en `StudioEditor.tsx` para bloquear guardado sin autocorregir topologías ambiguas.
- [ ] 4.3 Actualizar `packages/export-import/` para exportar/importar `2026-02` y leer `2026-01` sin migración.
- [ ] 4.4 Crear pruebas de Studio en `apps/studio-web/**/control-nodes*.test.tsx` para default visible, puertos dinámicos y bloqueo de guardado.

## Phase 5: Verificación integrada
- [ ] 5.1 Ejecutar pruebas cruzadas schema→compiler→runtime con flujos `if_else`/`switch` que convergen en `merge` y verificar una sola continuación.
- [ ] 5.2 Verificar export/import de fixtures `2026-01` y `2026-02`, documentando que no existe conversión automática.
- [ ] 5.3 Añadir a `openspec/changes/logic-control-nodes/verify-report.md` la matriz de escenarios de las cuatro delta specs y resultados de pruebas.
