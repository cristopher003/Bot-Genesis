# Flow Execution Specification (Delta)

## ADDED Requirements

### Requirement: ExecutionResult exposes final variables

`execute` / `aexecute` MUST include the final `FlowState.variables` map on
`ExecutionResult` for both success and error paths when a final state exists.
On hard failures before invoke completes, `variables` MAY be omitted or empty.

#### Scenario: Success returns written variables

- GIVEN a flow with `set_variable` writing `step`
- WHEN `execute` returns `status=success`
- THEN `ExecutionResult.variables` contains that `step` value

## MODIFIED Requirements

### Requirement: Intra-turn determinism unchanged

Session hydration is a caller concern (runtime/standalone). The executor MUST
continue to treat the `variables` argument as the complete initial map for the
turn; it MUST NOT open a SessionStore itself.

#### Scenario: Executor remains store-agnostic

- GIVEN two calls to `execute` with identical inputs including `variables`
- WHEN no external store is involved
- THEN outputs and final variables are identical (determinism within a turn)
