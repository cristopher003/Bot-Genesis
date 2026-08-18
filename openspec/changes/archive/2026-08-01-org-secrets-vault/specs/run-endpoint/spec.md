# Delta for Run Endpoint

## ADDED Requirements

### Requirement: Internal secretOverlay on RunRequest

`RunRequest` MAY include optional `secretOverlay` (string map) for the internal control-plane → runtime hop. Runtime MUST install it as a request-scoped overlay for secret resolution and MUST clear it after the run. Runtime MUST NOT echo overlay values in `RunResult` or logs. Standalone deployments MAY omit the field and rely on process env.

#### Scenario: Run with overlay resolves LLM key

- GIVEN a `/run` body with `secretOverlay` containing the LLM env var name
- WHEN an `llm` node resolves its `apiKeyEnvVar`
- THEN the overlay value is used
- AND the `RunResult` does not contain the overlay map or secret values
