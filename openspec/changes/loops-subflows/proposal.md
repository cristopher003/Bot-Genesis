# Proposal: loops-subflows

## Product framing

Capacidad horizontal: iterar y reutilizar lógica acotada en el lienzo, sin
agentes ReAct ni ciclos infinitos. Aplicable a reintentos de validación,
paginación HTTP, micro-flujos reutilizables — independiente de canal/dominio.

## Intent

Hoy el compilador **rechaza todo ciclo**. Hace falta un `loop` con tope y
condición, más un `subflow` que ejecute un FlowIR anidado con profundidad
máxima.

## Scope

### In Scope

- Nodo `loop` (2026-02): `maxIterations` (1..100) + `condition` (AST de `if_else`).
  Puertos `body` / `done`; multi-inbound permitido (entrada + continue).
- Ciclos legales: el grafo sin aristas *hacia* nodos `loop` MUST ser DAG.
- Nodo `subflow`: `config.nodes` + `config.edges` (+ schemaVersion); invoke
  anidado; `maxDepth` default 3.
- `recursion_limit` LangGraph acorde a `maxIterations`.
- Studio forms + tests + docs.

### Out of Scope

- Loops infinitos, `break`/`continue` como nodos, foreach sobre arrays.
- Subflows por referencia a otro bot/versión del CP (solo inline en el FlowIR).
- Canales ricos / adjuntos (prioridades 4–5).

## Capabilities

### New Capabilities

- `loops-subflows`: loop acotado + subflow inline anidado.

### Modified Capabilities

- `flow-execution`: dispatch loop/subflow; recursion_limit; ciclos legales.
- `canvas-flow-compiler`: validación de ciclos acotados; multi-inbound en loop.
- `studio-web`: paleta + forms.

## Approach

1. `loop` = conditional_edges (`body`|`done`) + contador en `variables._loopCounters`.
2. Ciclos: quitar inbound→loop y exigir DAG; así todo ciclo pasa por un loop.
3. `subflow` = `aexecute` anidado con `ExecutionContext.subflow_depth`.

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| GraphRecursionError | Med | Limit = f(nodes, maxIterations) |
| Contadores en variables | Low | Prefijo reservado `_loop*` documentado |
| Subflow enorme | Low | max 20 nodos nested; maxDepth |

## Rollback Plan

Quitar nodos/schemas; flujos con loop/subflow dejan de validar.

## Success Criteria

- [ ] Loop con condición + tope ejecuta N veces body y sale por `done`.
- [ ] Ciclo sin nodo `loop` sigue rechazado.
- [ ] Subflow anidado propaga `current_text`/`variables` y respeta maxDepth.
- [ ] Suites verdes.
