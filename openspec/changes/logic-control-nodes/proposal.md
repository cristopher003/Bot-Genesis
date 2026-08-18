# Proposal: Logic Control Nodes

## Status

**Historical umbrella — superseded, never implemented.** Se conserva para explicar el
origen del diseño, pero no debe ejecutarse ni verificarse como un change activo. Su alcance
se dividió en:

- [`../state-and-branching/`](../state-and-branching/) para estado, rutas y barriers.
- [`../deterministic-http-tools/`](../deterministic-http-tools/) para el tool HTTP
  determinista que consume el estado.

Las capacidades de despliegue y canales se planifican en
[`../standalone-deployable-app/`](../standalone-deployable-app/) y
[`../whatsapp-channel/`](../whatsapp-channel/). Ante diferencias, los changes nuevos son
normativos.

## Intent

Diseñar el backlog para flujos LangGraph con control explícito: decisiones, estado, espera, enrutamiento dinámico y sincronización. El contrato debe eliminar el fan-out implícito, que hoy permite resultados concurrentes ambiguos.

## Scope

### In Scope
- Especificar `if_else`, `set_variable`, `delay`, `switch` dinámico y `merge`.
- Definir la semántica LangGraph de estado, rutas condicionales y barreras de unión.
- Evolucionar Canvas, registro de nodos, compilador y FlowIR de forma versionada.
- Definir validación, diagnósticos y pruebas de contratos para topologías de control.

### Out of Scope
- Implementar nodos, UI, esquema o compilador.
- Loops, subflujos, checkpoints persistentes, human-in-the-loop y streaming.
- Mantener compatibilidad automática con flujos que tengan fan-out ambiguo.

## Capabilities

### New Capabilities
- `logic-control-nodes`: contrato de nodos de control y sus semánticas ejecutables.

### Modified Capabilities
- `canvas-flow-compiler`: compilación y validación de rutas/control explícito.
- `flow-execution`: traducción FlowIR→LangGraph con estado, rutas y barreras.
- `studio-web`: edición y diagnóstico de nodos de lógica.

## Approach

Fase 1 — contrato: definir puertos, configuración, estado y errores. `if_else` expone salidas `true`/`false`; `set_variable` aplica actualizaciones deterministas al estado; `delay` suspende asincrónicamente; `switch` calcula una clave y sólo selecciona una ruta declarada o `default`; `merge` declara sus entradas esperadas y una política `join`/barrier explícita.

Fase 2 — modelo IR: introducir una revisión aditiva y versionada de FlowIR con metadatos de ruta y unión, sin sobrecargar aristas genéricas. El compilador debe rechazar: más de una ruta seleccionable desde un puerto ordinario, ramas sin destino, `switch` sin `default` y `merge` sin cardinalidad/barrier declarados.

Fase 3 — mapeo: el diseño detallará `StateGraph`, actualizaciones/reducers de estado y `add_conditional_edges`; `merge` sólo avanza tras satisfacer su barrier. La evolución posterior podrá añadir loops, subflujos y checkpoints como extensiones de FlowIR, sin reinterpretar estos contratos.

## Affected Areas

| Area | Impact | Description |
|---|---|---|
| `packages/flow-schema` | Modified | Canvas/FlowIR versionados y validadores |
| `packages/node-definitions` | Modified | Definiciones, puertos y config de lógica |
| `packages/flow-executor` | Modified | Compilación LangGraph y semántica de estado |
| `apps/studio-web` | Modified | Palette, configuración y diagnósticos |

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Cambio de contrato IR | Medium | Versionar y validar en persistencia |
| Estado/race conditions | Medium | Reducers y barrier explícitos |
| Fan-out legado ambiguo | High | Rechazo determinista y migración explícita |

## Rollback Plan

Mantener FlowIR actual como contrato de lectura; retirar la nueva revisión, sus validadores y nodos antes de habilitar su persistencia. No convertir versiones existentes.

## Dependencies

- Diseño de compatibilidad de la versión FlowIR y decisiones de migración.

## Success Criteria

- [ ] Specs definen escenarios Given/When/Then para los cinco nodos.
- [ ] Ninguna topología aceptada tiene fan-out o join implícito.
- [ ] Diseño demuestra el mapeo determinista a LangGraph y la evolución de FlowIR.
