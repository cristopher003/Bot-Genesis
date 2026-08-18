# State and Branching Specification

## ADDED Requirements

### Requirement: Portable state expressions

Conditions and assignments MUST use the declared allowlisted AST and MUST resolve only
declared JSON paths and literals. The system MUST NOT evaluate arbitrary source code.

#### Scenario: Allowed condition selects one branch
- GIVEN an `if_else` comparing `variables.plan` with literal `premium`
- WHEN the condition evaluates true
- THEN only the `true` route SHALL execute

#### Scenario: Arbitrary expression is rejected
- GIVEN a condition containing JavaScript, Python, or an unknown operator
- WHEN the flow is validated
- THEN validation MUST fail before persistence or execution

### Requirement: Deterministic state updates

`set_variable` MUST emit an isolated state patch. Concurrent writes to the same variable
without an explicit reducer MUST fail instead of using execution order.

#### Scenario: Independent patches merge
- GIVEN two concurrent branches update different declared variables
- WHEN the superstep completes
- THEN both values MUST be present regardless of branch completion order

#### Scenario: Conflicting patch fails
- GIVEN two concurrent branches update the same variable
- WHEN the topology is compiled or executed
- THEN the system MUST return a deterministic conflict error

### Requirement: Explicit switch routing

`switch` MUST declare unique routes and `default`; it SHALL activate exactly one route.

#### Scenario: Unknown key uses default
- GIVEN a valid switch with no route matching the evaluated key
- WHEN it executes
- THEN only `default` SHALL execute

#### Scenario: Exactly one switch route active
- GIVEN a switch whose evaluated key matches route `premium`
- WHEN it executes
- THEN only the `premium` route SHALL execute
- AND no other switch route SHALL execute in the same decision

## REMOVED Requirements (beta scope)

### Requirement: Explicit merge barrier

**Reason:** `merge` is out of scope for beta stable; deferred to post-beta extension.

**Migration:** Flows MUST NOT persist or export `merge` nodes until a follow-up change
reintroduces this requirement.

### Requirement: Non-blocking delay

**Reason:** `delay` is out of scope for beta stable; deferred to post-beta extension.

**Migration:** Flows MUST NOT persist or export `delay` nodes until a follow-up change
reintroduces this requirement.
