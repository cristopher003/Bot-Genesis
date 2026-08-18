# Proposal: delay-merge-nodes

## Product framing

Capacidad horizontal de control de flujo: esperar en una ruta y unir ramas
paralelas explícitas. Sirve a onboarding con pausas, fan-out HTTP + ensamblado,
y cualquier dominio — no a un canal concreto.

## Intent

Completar lo diferido de Fase 1 / `state-and-branching`: nodos `delay` y
`merge`, más el `fork` mínimo imprescindible para crear fan-out legal (hoy el
compilador prohíbe fan-out y joins implícitos).

## Scope

### In Scope

- Nodo `delay`: `config.durationMs` (≥ 0), suspende solo esa ruta (`asyncio.sleep`).
- Nodo `fork`: salidas nombradas; dispara **todas** las ramas (fan-out explícito).
- Nodo `merge`: `expectedInputs` + `mode: "all"`; barrier LangGraph
  (`add_edge([…], merge)`); passthrough de estado.
- Schema 2026-02 (control); registro Studio; validación topológica.
- Tests schema → compiler → runtime; docs/manual breves.

### Out of Scope

- `mode: "any"`, cancelación de hermanas, loops/subflujos (prioridad 3).
- Combinar `current_text` por política rica (post-merge: autor usa `text_response`).
- Redis/colas, delay persistente cross-process, human-in-the-loop.

## Capabilities

### New Capabilities

- `delay-merge`: delay, fork y merge con barrier `all`.

### Modified Capabilities

- `flow-execution`: dispatch + fan-out/fan-in controlados en compiler.
- `canvas-flow-compiler`: excepciones topológicas fork/merge.
- `studio-web`: paleta + forms + handles dinámicos.
- `export-import-bundle`: bundles 2026-02 con estos nodos.

## Approach

1. `delay` lineal (`in`→`out`), sin tocar variables.
2. Solo `fork` puede fan-out; solo `merge` admite N inbound.
3. Runtime: múltiples `add_edge(fork, branch_i)`; barrier
   `add_edge(branch_nodes, merge)`.
4. Reducers existentes absorben escrituras paralelas; conflicto de misma clave
   `variables` en un superstep sigue siendo error LangGraph (autor evita).

## Affected Areas

| Area | Impact |
|------|--------|
| `packages/flow-schema/schemas/*` | `delay`/`fork`/`merge` configs |
| `packages/flow-schema/src/canvas-compiler.ts` | topología |
| `packages/flow-executor/.../compiler.py` | fan-out/barrier |
| `packages/node-definitions` + Studio | UI |
| `docs/manual-usuario.md` + roadmap | docs |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Parallel `current_text` LWW | Med | Docs: fijar texto tras merge |
| Barrier LangGraph API drift | Low | Test de integración acotado |
| Nested fork sin merge | Med | Validar que cada fork cierra en merge |

## Rollback Plan

Revertir nodos/schemas; bundles con fork/merge dejan de validar. Flujos 2026-02
sin estos nodos intactos.

## Dependencies

- FlowIR 2026-02 y branching existentes.
- LangGraph `add_edge` con lista de fuentes (barrier).

## Success Criteria

- [ ] `delay` retrasa esa ruta el `durationMs` configurado.
- [ ] `fork`→2 ramas→`merge` ejecuta ambas y continúa una sola vez.
- [ ] Fan-out/join fuera de fork/merge siguen rechazados.
- [ ] Suites verdes + ejemplo o fixture documentado.
