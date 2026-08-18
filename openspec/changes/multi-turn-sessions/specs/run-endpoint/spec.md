# Run Endpoint Specification (Delta)

## ADDED Requirements

### Requirement: Hydrate and persist session on /run

When session is active for the request, `POST /run` MUST load stored variables for
`(scopeKey, sessionId)`, merge with request variables (request wins on key
conflict), pass the merge into `execute`, and after `status=success` save or
delete according to `_endSession`.

#### Scenario: Two-turn step machine via /run

- GIVEN session active and a flow that sets `step` on first message
- WHEN `/run` is called twice with the same `sessionId`
- THEN the second call's graph input variables include `step` from the first

#### Scenario: Store failure is fail-closed

- GIVEN session active and the session store unavailable
- WHEN `/run` is invoked
- THEN the response MUST NOT claim `status=success` with silently dropped persistence
- AND MUST surface an error path (`status=error` or HTTP 5xx with structured detail)

## MODIFIED Requirements

### Requirement: RunResult may include variables

`RunResult` MAY include a `variables` object (JSON) reflecting the final flow
variables after execution. Consumers MUST tolerate absence of the field for older
runtimes. Values MUST NOT include secret overlay material.

#### Scenario: Successful run returns variables for inspection

- GIVEN a successful run that wrote `variables.step="menu"`
- WHEN the client reads `RunResult`
- THEN `variables.step` equals `"menu"` when the runtime supports the field
