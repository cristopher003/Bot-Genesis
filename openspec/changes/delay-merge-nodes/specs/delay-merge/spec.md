# Delay / Fork / Merge Specification

## Purpose

Control de flujo: espera acotada, fan-out explícito y unión barrier `all`.

## Requirements

### Requirement: Delay suspends the current route

`delay` MUST sleep `config.durationMs` milliseconds (integer ≥ 0) and MUST NOT
alter `variables`. MUST NOT block unrelated parallel routes.

#### Scenario: Positive delay

- GIVEN `durationMs: 50` on the only path
- WHEN the node executes
- THEN wall time for that node is ≥ 50ms
- AND `current_text` / `variables` are unchanged by the delay itself

#### Scenario: Invalid duration rejected

- GIVEN `durationMs: -1` or non-integer
- WHEN Canvas/FlowIR is validated
- THEN validation fails

### Requirement: Fork fans out all branches

`fork` MUST declare `branches` (unique non-empty names) as output ports and
MUST schedule every connected branch (not XOR like `switch`).

#### Scenario: Two branches both run

- GIVEN fork with branches `a`,`b` each leading to a distinct delay then merge
- WHEN execute succeeds
- THEN both delays ran
- AND merge continued exactly once

### Requirement: Merge barrier all

`merge` MUST declare `expectedInputs` and `mode: "all"`. MUST advance only after
every expected input arrived once in the same execution. MUST NOT accept
`mode` other than `all` in this change.

#### Scenario: Continues after all inputs

- GIVEN merge expecting `a` and `b`
- WHEN both predecessors complete
- THEN merge runs once and downstream executes

#### Scenario: Incomplete expectedInputs rejected at compile

- GIVEN merge missing an edge for one expected input
- WHEN compile runs
- THEN compilation fails with a topology diagnostic

### Requirement: Implicit fan-out and join remain forbidden

Nodes that are not `fork` MUST NOT fan out. Nodes that are not `merge` MUST NOT
have multiple inbound edges.

#### Scenario: Fan-out from set_variable rejected

- GIVEN `set_variable` with two outgoing edges
- WHEN compile runs
- THEN error (unchanged policy)
