# Design: state-and-branching

## Technical Approach

Una revisión aditiva de Canvas/FlowIR declara `state`, rutas etiquetadas y barriers. El
evaluador acepta paths JSON (`input.*`, `variables.*`), literales y comparadores
`eq/ne/gt/gte/lt/lte/in/exists`; MUST NOT ejecutar Python, JavaScript ni plantillas.
`set_variable` produce patches aislados. Dos ramas que escriben la misma clave en una
superstep fallan. **`delay` y `merge` quedan fuera del alcance beta** (post-beta); el diseño
de barriers se reserva sin implementar en Fase 1.

## Architecture Decisions

| Decisión | Elección | Razón |
|---|---|---|
| Expresiones | AST declarativo allowlisted | Portable y sin ejecución arbitraria |
| Routing | `add_conditional_edges` | Una única transición por decisión |
| Estado | patches + reducer por clave única | Evita last-write-wins |
| Merge | post-beta (no implementar en beta) | Evita joins implícitos en fase posterior |
| Compatibilidad | revisión nueva; lectura previa sin conversión | Rollback seguro |

## Data Flow

```mermaid
sequenceDiagram
  participant C as Canvas compiler
  participant G as StateGraph
  participant S as FlowState
  C->>G: nodos + rutas condicionales
  G->>S: evaluar decisión / aplicar patch
  S-->>G: una etiqueta de ruta
  G->>G: ejecutar sólo esa transición
  Note over G,S: merge/delay fuera de alcance beta
```

## Interfaces

```ts
type Operand = { path: string } | { literal: unknown };
type Condition = { op: "eq"|"ne"|"gt"|"gte"|"lt"|"lte"|"in"|"exists"; left: Operand; right?: Operand };
type StatePatch = { variable: string; value: Operand };
// MergeConfig — post-beta; no usar en persistencia beta
```

## Modules and Files

- `packages/flow-schema/schemas/{canvas,flow.ir}.schema.json`
- `packages/flow-schema/src/{canvas-compiler,validators,control-expression}.ts`
- `packages/node-definitions/src/index.ts`
- `packages/flow-executor/python/flow_executor/{state,compiler}.py`
- `packages/flow-executor/python/flow_executor/nodes/control.py`
- `packages/export-import/`
- `apps/studio-web/app/components/studio/StudioEditor.tsx`

## Rollout and Rollback

Publicar schemas/lectura primero; después runtime y Studio bajo soporte de revisión. Sólo
entonces permitir persistencia/export. Rollback bloquea nuevos documentos y conserva la
lectura previa; no hay migración destructiva.

## Testing Strategy

Cada fase añade fixtures y pruebas del módulo modificado. La verificación final cubre
schema→compiler→runtime→bundle en hosted y standalone, además de lint/typecheck/build.
