# Design: Logic Control Nodes

> **Diseño histórico, no aplicable.** Las decisiones vigentes se encuentran en
> `state-and-branching` y `deterministic-http-tools`. Este archivo conserva el razonamiento
> del umbrella original y no autoriza implementación.

## Technical Approach

Este cambio queda como backlog de diseño, sin código. Se añade una revisión aditiva de FlowIR (`2026-02`) y Canvas para representar control explícito: rutas etiquetadas, puertos dinámicos de `switch` y contratos de `merge`. El compilador actual sólo usa `add_edge`; la futura implementación separará aristas de datos ordinarias de rutas de control y emitirá `add_conditional_edges` para decisiones.

## Architecture Decisions

| Decisión | Elección | Alternativas descartadas | Justificación |
|---|---|---|---|
| Routing condicional | `if_else` y `switch` retornan exactamente una etiqueta y se compilan con `StateGraph.add_conditional_edges`. | Añadir todas las aristas con `add_edge`; ejecutar predicados en la UI. | Evita fan-out implícito y deja que LangGraph programe una única transición. |
| Puertos dinámicos | `switch.config.cases` define etiquetas estables; sus salidas se materializan en Canvas/FlowIR y requieren `default`. | Puerto genérico con destinos en config; puertos creados sólo en runtime. | El grafo es validable, visible y exportable antes de ejecutarse. |
| Unión | `merge` declara `expectedInputs`, `mode: "all"`, y una salida `out`; el compilador crea un barrier explícito antes de continuar. | Convergencia automática por múltiples `add_edge`; `mode: "any"`. | Elimina carreras y ambigüedad; `any` queda para una futura propuesta con cancelación/selección definida. |
| Concurrencia de estado | Estado separado en `variables: dict[str, JSONValue]`, `route_tokens` y `merge_tokens`; escrituras concurrentes sólo mediante reducers deterministas (map-merge por clave única, lista ordenada por token). | El actual last-write-wins; un diccionario mutable compartido. | El reducer actual reconoce que el último valor paralelo es no determinista; control no puede depender de ello. |
| Compatibilidad | Lectura de `2026-01` permanece lineal; `2026-02` exige control explícito y no convierte fan-out legado. | Migración automática. | Cumple el rechazo determinista indicado en la propuesta y permite rollback por versión. |

## Data Flow

```mermaid
sequenceDiagram
  participant C as Canvas compiler
  participant G as StateGraph
  participant S as FlowState
  C->>G: add_node(control); add_conditional_edges()
  G->>S: ejecuta if_else/switch, escribe route_token
  S-->>G: etiqueta true/false/case/default
  G->>G: programa únicamente el destino etiquetado
  par ramas declaradas
    G->>S: registra merge_token por entrada
  end
  G->>G: barrier merge espera expectedInputs
  G->>S: reducer determinista y salida out
```

`set_variable` evalúa el valor configurado y devuelve una actualización aislada de `variables`; conflictos sobre la misma clave dentro de una superstep son error de compilación/topología. `delay` usa `asyncio.sleep` dentro de su ejecutor y no altera rutas ni estado.

## Interfaces / Contracts

```ts
type ControlRoute = { label: string; kind: "branch" | "default" };
type SwitchConfig = { expression: string; cases: Record<string, ControlRoute>; default: ControlRoute };
type MergeConfig = { expectedInputs: string[]; mode: "all" };
type FlowEdge = { from: PortRef; to: PortRef; semantics?: "data" | "control"; route?: string };
```

`if_else` tiene `true`/`false`; `switch` sólo permite casos declarados o `default`; `merge` recibe cada `expectedInputs` una vez. El validador semántico, además de JSON Schema, SHALL rechazar puerto inexistente, ruta sin destino, ruta ordinaria con más de un destino seleccionable, `switch` sin `default`, `merge` incompleto y ciclos (loops siguen fuera de alcance).

## File Changes

| Archivo | Acción | Descripción |
|---|---|---|
| `openspec/changes/logic-control-nodes/design.md` | Crear | Este backlog técnico. |
| `packages/flow-schema/schemas/{canvas,flow.ir}.schema.json` | Modificar (fase 1) | Revisión `2026-02`, semántica de aristas y contratos control. |
| `packages/flow-schema/src/{canvas-compiler,validators}.ts` | Modificar (fase 1) | Compilación/diagnósticos semánticos deterministas. |
| `packages/node-definitions/src/index.ts` | Modificar (fase 2) | Cinco definiciones y puertos dinámicos. |
| `packages/flow-executor/python/flow_executor/{compiler,state}.py` | Modificar (fase 3) | Conditional edges, reducers y barriers. |
| `packages/flow-executor/python/flow_executor/nodes/{__init__,control}.py` | Modificar/crear (fase 3) | Registro y ejecutores de control. |
| `apps/studio-web/app/components/studio/StudioEditor.tsx` | Modificar (fase 4) | Handles dinámicos y diagnósticos de control. |
| Pruebas de schema, compiler, executor y studio | Crear/modificar (por fase) | Contratos, carreras, barriers y UX. |

## Testing Strategy

| Capa | Prueba |
|---|---|
| Schema/compiler | Rechazos anteriores y FlowIR `2026-02` válido. |
| Executor | Una ruta seleccionada; `merge` espera todas; reducers reproducibles. |
| Studio | Render de puertos dinámicos y diagnóstico antes de guardar. |

## Migration / Rollout

Fase 0: especificar fixtures y diagnósticos. Fase 1: schema/compilador sin habilitar persistencia. Fase 2: registro/Studio. Fase 3: runtime y pruebas de concurrencia. Fase 4: habilitar guardado de `2026-02` tras compatibilidad export/import. No se migran flujos `2026-01`; se rechazan topologías ambiguas al intentar adoptar la nueva revisión.

## Open Questions

- [ ] Definir el lenguaje seguro de `expression` (no evaluar Python/JavaScript arbitrario).
- [ ] Confirmar si un `merge` debe combinar `current_text` o sólo `variables`; el diseño asume salida explícita para evitar last-write-wins.
