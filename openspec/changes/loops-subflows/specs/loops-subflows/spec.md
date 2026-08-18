# Loops and Subflows Specification

## Requirements

### Requirement: Bounded loop

`loop` MUST evaluate `condition` and take `body` while iterations `< maxIterations`
and the condition holds; otherwise MUST take `done`. MUST track iterations in
`variables._loopCounters`.

#### Scenario: Three body iterations then done

- GIVEN maxIterations 3 and a condition that stays true
- WHEN execute runs with a body that returns to the loop
- THEN body runs exactly 3 times and the flow exits via `done`

#### Scenario: Condition false exits immediately

- GIVEN a false condition
- WHEN the loop is entered
- THEN route is `done` and body does not run

### Requirement: Cycles require a loop node

A canvas/FlowIR whose cycles do not pass through a `loop` node MUST be rejected.

#### Scenario: Bare cycle rejected

- GIVEN A→B→A without a loop node
- WHEN compile runs
- THEN compilation fails

### Requirement: Nested subflow

`subflow` MUST execute its inline nodes/edges as a nested flow, merging resulting
`current_text` and `variables` into the parent. MUST fail if `subflow_depth`
would exceed `maxDepth`.

#### Scenario: Nested success

- GIVEN a subflow that sets text to "ok"
- WHEN the parent runs
- THEN parent `current_text` is `ok`

#### Scenario: Depth exceeded

- GIVEN nested subflows deeper than maxDepth
- WHEN execute runs
- THEN status is error
