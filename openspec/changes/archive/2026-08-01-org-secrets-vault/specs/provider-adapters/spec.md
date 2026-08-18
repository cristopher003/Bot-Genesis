# Delta for Provider Adapters

## MODIFIED Requirements

### Requirement: Secret Resolution via Env-Var Name (ADR-0009)

Secrets MUST be resolved at execution time by name. Resolution order MUST be: (1) request-scoped secret overlay if present, then (2) `os.environ[<name>]`. The resolved value MUST NOT appear in logs, span attributes, `ExecutionResult`, or error messages. Canvas/export continue to carry names only.

#### Scenario: Overlay wins over process env

- GIVEN overlay `{ "OPENAI_API_KEY": "from-vault" }` and process env `OPENAI_API_KEY=from-env`
- WHEN `resolve_secret("OPENAI_API_KEY", ...)` runs
- THEN the overlay value is returned

#### Scenario: Missing overlay and env fails with name only

- GIVEN neither overlay nor process env provides the name
- WHEN resolution runs
- THEN `MissingSecretError` names the variable
- AND no secret value appears in the error
