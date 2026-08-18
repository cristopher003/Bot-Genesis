# Design: delay-merge-nodes

## Technical Approach

Tres nodos de control bajo `schemaVersion: "2026-02"`:

| Nodo | Rol |
|------|-----|
| `delay` | Sleep acotado en la ruta actual |
| `fork` | Fan-out explícito (todas las salidas disparan) |
| `merge` | Fan-in barrier `mode: "all"` |

Sin bump a 2026-03: mismos mecanismos de puertos dinámicos que `switch`.

## Architecture Decisions

| Decisión | Elección | Razón |
|---|---|---|
| Fan-out | Solo nodo `fork` | Evita joins implícitos; topología validable |
| Barrier | LangGraph `add_edge([preds…], merge)` | API nativa; menos estado custom |
| `merge.mode` | Solo `"all"` | `any` implica cancelación — fuera de alcance |
| `current_text` en paralelo | Last-write-wins (reducer actual) | Autor fija texto **después** del merge |
| `delay` units | `durationMs` int ≥ 0 | Alineado a `policies.timeoutMs` |
| Cap delay | `durationMs ≤ policies.timeoutMs` (si hay policies) o max 300_000 | Evita sleeps infinitos |
| Nested fork | MUST cerrar cada fork en un merge descendiente | Rechazo en compiler |

## Config contracts

```ts
type DelayConfig = { durationMs: number }; // integer, 0..300000
type ForkConfig = { branches: string[] };  // ≥1, unique, pattern route-like
type MergeConfig = { expectedInputs: string[]; mode: "all" }; // ≥1, unique
```

Ports:

- `delay`: `in` → `out`
- `fork`: `in` → cada `branches[i]`
- `merge`: cada `expectedInputs[i]` → `out`

## Topology rules (compiler)

1. Nodo no-`fork` con >1 salida conectada → error (igual que hoy).
2. Nodo no-`merge` con >1 inbound → error (igual que hoy).
3. `fork`: todas las salidas declaradas MUST estar conectadas.
4. `merge`: cada `expectedInputs` MUST tener exactamente un edge entrante.
5. Desde cada `fork`, todo camino MUST alcanzar un `merge` (sin ciclos; loops fuera).

## Runtime compilation

```
fork F → B1, B2, …:
  for Bi: builder.add_edge(F, Bi)

… Bi paths …

merge M ← P1…Pn (predecessors that connect into M):
  builder.add_edge([P1, …, Pn], M)   # barrier
  builder.add_edge(M, downstream)    # or END
```

`execute_delay`: `await asyncio.sleep(durationMs/1000)`; return `{}` o passthrough.
`execute_fork` / `execute_merge`: identity (routing es del graph).

## Studio

- Forms: durationMs; lista de branches; lista expectedInputs + mode fixed `all`.
- Seed: delay `{ durationMs: 1000 }`; fork `{ branches: ["a","b"] }`;
  merge `{ expectedInputs: ["a","b"], mode: "all" }`.
- Al añadir → bump canvas a `2026-02`.

## Testing

| Capa | Caso |
|------|------|
| Schema | configs válidos/inválidos |
| Compiler TS/Py | fork fan-out ok; join no-merge fail; delay ok |
| Executor | delay ≥ duration; fork+2 delays+merge una continuación |
| Studio | seeds + forms |

## Rollback

Quitar tipos del registry/schema/compiler; no migración DB.
