# Proposal: state-and-branching

## Intent

Incorporar estado y branching explícitos para que un flujo produzca transiciones
reproducibles y nunca dependa del orden accidental de aristas o escrituras concurrentes.

## Scope

### In Scope (beta)
- Estado JSON tipado y actualizaciones deterministas con `set_variable`.
- `if_else` y `switch` con rutas explícitas (exactamente una ruta activa por decisión).
- Revisión versionada de Canvas/FlowIR, diagnósticos y edición en Studio.
- Mapeo a LangGraph compartido por runtime hosted y standalone.

### Out of Scope
- **`delay` y `merge` en beta** — pospuestos a post-beta; requieren change propio o extensión
  de este change antes de habilitar persistencia/export.
- Loops, subflujos, checkpoints, human-in-the-loop y expresiones arbitrarias.
- Conversión automática de FlowIR previo o fan-out ambiguo.
- Tools HTTP y canales, cubiertos por changes independientes.

## Capabilities

### New Capabilities
- `state-and-branching`: estado, evaluación segura, rutas y unión explícita.

### Modified Capabilities
- `canvas-flow-compiler`, `flow-execution`, `studio-web`, `export-import-bundle`.

## Approach

Definir un lenguaje de expresiones limitado a paths JSON, literales y comparadores
allowlisted. Canvas materializa puertos; FlowIR conserva rutas y barriers. El compilador
rechaza fan-out/join implícito y el runtime usa reducers deterministas.

## Affected Areas

| Módulo | Cambio |
|---|---|
| `packages/flow-schema` | schemas, evaluator, compiler y diagnósticos |
| `packages/node-definitions` | tres nodos beta y puertos |
| `packages/flow-executor` | estado, ejecutores, conditional edges y barriers |
| `packages/export-import` | compatibilidad de revisión |
| `apps/studio-web` | palette, inspector, handles y errores |

## Risks

- Cambiar el IR puede romper bundles: revisión aditiva y lectura de la anterior.
- Reducers ambiguos pueden variar resultados: conflicto sobre una clave en la misma
  superstep MUST fallar.

## Rollback Plan

Deshabilitar creación/guardado de la revisión nueva, retirar los nodos de Studio y
continuar leyendo/ejecutando la revisión previa. No migrar ni reescribir versiones
existentes.

## Success Criteria

- [ ] Una decisión activa exactamente una ruta.
- [ ] `switch` activa exactamente una ruta o `default`.
- [ ] Hosted y standalone producen resultados equivalentes.
- [ ] Flujos previos se leen sin conversión.
