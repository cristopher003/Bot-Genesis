# Flow Execution Specification (Delta)

## ADDED Requirements

### Requirement: delay fork merge dispatch

`NODE_EXECUTORS` MUST register `delay`, `fork`, and `merge`. The compiler MUST
emit LangGraph fan-out from `fork` and a multi-source barrier edge into `merge`.

#### Scenario: Barrier waits for both predecessors

- GIVEN fork → two delays → merge → chat_output
- WHEN execute runs
- THEN status is success and merge is not skipped early
