# Spec delta: control-plane-crud

## MODIFIED Requirements

### Requirement: Run request variables are JSON

`RunBotVersionDto.variables` (used by draft/run and version/run) MUST accept a
JSON object whose values are not limited to strings (booleans/objects/arrays
allowed), matching `run-request.schema.json`. Deep validation remains Ajv on
the assembled `RunRequest`.

#### Scenario: Boolean resume flag accepted by DTO

- GIVEN a draft/run body with `variables: { "_awaitExternal": false, "externalResult": "ok" }`
- WHEN the request is validated by Nest + Ajv
- THEN it is not rejected solely because values are non-string
