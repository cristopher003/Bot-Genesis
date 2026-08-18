# Canvas Flow Compiler Specification (Delta)

## ADDED Requirements

### Requirement: Compile delay fork merge

The compiler MUST materialize fork branch ports and merge expectedInputs ports,
MUST allow multi-inbound only for `merge`, and MUST allow multi-outbound only
for `fork`.

#### Scenario: Fork outputs match branches

- GIVEN fork `branches: ["a","b"]`
- WHEN compiled
- THEN FlowIR node outputs are `["a","b"]` (order stable as declared)
