# Design: loops-subflows

## Architecture Decisions

| Decisión | Elección | Razón |
|---|---|---|
| Forma del loop | `while` con `condition` + `maxIterations` | Determinista; reutiliza AST de condiciones |
| Contador | `variables._loopCounters[nodeId]` | Sin bump de FlowState; exportable |
| Ciclos legales | Grafo sin edges→`loop` es DAG | Todo ciclo pasa por un loop; simple de validar |
| Multi-inbound | Permitido en `loop` y `merge` | Entrada + continue |
| Subflow | FlowIR inline (`nodes`/`edges`) | Export-first sin resolver bots remotos |
| Profundidad | `maxDepth` default 3 (config opcional en subflow) | Evita recursión explosiva |

## Config

```ts
type LoopConfig = {
  maxIterations: number; // int 1..100
  condition: Condition;  // same as if_else
};

type SubflowConfig = {
  schemaVersion: "2026-01" | "2026-02";
  nodes: FlowNode[];     // 1..20
  edges: FlowEdge[];
  maxDepth?: number;     // 1..5, default 3
};
```

Ports: `loop` `in` → `body`|`done`; `subflow` `in` → `out`.

## Runtime — loop

```
execute_loop:
  n = counters[id] or 0
  if n < maxIterations and evaluate(condition):
    counters[id] = n+1; decision=body
  else:
    clear counters[id]; decision=done
  write _loopCounters + _loopDecisions[id]

choose_route(loop) -> _loopDecisions[id]
```

Compiled with `add_conditional_edges` like `if_else`.

## Runtime — subflow

```
nested = FlowIr(flowId=f"{parent}:{node.id}", nodes, edges, schemaVersion)
if ctx.subflow_depth >= maxDepth: fail
result = await aexecute(nested, input_text=current_text, variables=variables, depth+1)
on success: return {current_text, variables} from result
```

Nested flow MUST NOT contain another `subflow` that would exceed depth (enforced at runtime).

## Topology

1. Multi-inbound OK for `merge` | `loop`.
2. Edges with `to` ∈ loopIds removed → remaining MUST be acyclic.
3. `loop` MUST connect `body` y `done`.
4. `if_else`/`switch` MUST NOT target `loop` directly? Allow — XOR into loop is fine for entry. Continue from body path OK.

## recursion_limit

`len(nodes) * max(1, max(loop.maxIterations)) + 8` (+ factor subflow depth en nested calls).

## Studio

Seeds: loop `{ maxIterations: 3, condition: is_truthy text }`; subflow minimal chat_input→text_response→chat_output inline.
Forms: maxIterations + condition editor (reuse IfElse); nested JSON advanced or simplified stub.

For Studio subflow UX v1: textarea JSON for nested flow OR seed a tiny template editable as JSON. Prefer seed template + hint "edita config en data" with a structured minimal form showing node count. Simplest: show JSON textarea for the nested flow package `{schemaVersion, nodes, edges}`.

## Testing

- Loop 3 iterations then done
- Cycle without loop → reject
- Subflow success + maxDepth exceed
