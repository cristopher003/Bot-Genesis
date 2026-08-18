# Spec delta: control-plane-crud

## ADDED Requirements

### Requirement: Shared registry includes plugins

`BotDraftsService.validateAndCompile` and `BotVersionsService` compile paths
MUST use a node registry built from `BASE_NODE_DEFINITIONS` plus the current
plugin catalog (same loader as `GET /plugins/catalog`).

#### Scenario: Publish with plugin node

- GIVEN catalog contains `demo_echo`
- WHEN a draft containing `demo_echo` is published
- THEN FlowIR is produced with that node type
- AND publish does not fail solely due to unknown type

---

### Requirement: NODE_CONFIG_VALIDATORS parity with base definitions

`NODE_CONFIG_VALIDATORS` MUST include exactly one entry per
`BASE_NODE_DEFINITIONS` type (`null` when no provider contract).

Catalog plugin types MUST be accepted by `findNodeConfigViolation` as
known-without-contract (skip), without adding them permanently to the base map.

#### Scenario: Core control nodes are known

- GIVEN a FlowIR node of type `text_response` (or `delay`, `await_external`, …)
- WHEN `findNodeConfigViolation` runs
- THEN it does not report unknown type

#### Scenario: Catalog type is known when provided

- GIVEN `extraKnownTypes` includes `demo_echo`
- WHEN `findNodeConfigViolation` sees a `demo_echo` node
- THEN no unknown-type violation
