# Standalone Deployable App Specification

## ADDED Requirements

### Requirement: Single-bundle persistent service

The standalone runtime MUST load exactly one validated bundle directory at startup and MUST
NOT contact Control Plane or a database. Startup MUST fail closed when validation fails.

#### Scenario: Valid bundle enables service

- GIVEN a directory with four valid canonical JSON files and required env vars set
- WHEN the FastAPI app starts with that `BUNDLE_DIR`
- THEN `/health` returns `status: ok` with bundle identity and version

#### Scenario: Invalid bundle prevents startup

- GIVEN a bundle missing `flow.ir.json` or with unsupported `schemaVersion`
- WHEN the app starts
- THEN the process MUST NOT serve `/run`
- AND diagnostics identify the failure

### Requirement: Beta channels API and webchat

The service MUST expose `POST /run` for programmatic execution and MUST serve a minimal
webchat UI at `/` that uses the same `/run` contract. Both channels MUST execute
`flow_executor.execute` on the loaded bundle only.

#### Scenario: Webchat run matches API run

- GIVEN the same `input.text` submitted via webchat and via `POST /run`
- WHEN both complete successfully
- THEN `output.text` is identical

#### Scenario: Webchat shows actionable error

- GIVEN a run that returns `status: error`
- WHEN the webchat receives the response
- THEN the user sees a readable error summary
- AND MAY expand technical details including `traceId`

### Requirement: Standalone run request constraints

Standalone `/run` MUST reject embedded `flowIr` and `secretOverlay`. It MUST require
`flowId` and `version` matching the loaded bundle. Secrets MUST be resolved only from process
environment using names declared in the bundle.

#### Scenario: flowIr rejected

- GIVEN a `RunRequest` including `flowIr`
- WHEN posted to standalone `/run`
- THEN the API returns `400`
- AND does not execute arbitrary flow content

#### Scenario: Version mismatch rejected

- GIVEN a request whose `version` differs from the loaded bundle
- WHEN posted to `/run`
- THEN the API returns `409` with expected identifiers

### Requirement: Health and operability

`GET /health` MUST report bundle `botId`, `name`, `version`, standalone `runtimeVersion`, and
declared `channels` served by this deployment.

#### Scenario: Health reflects loaded manifest

- GIVEN a successfully loaded bundle whose manifest lists channels `api` and `webchat`
- WHEN a client calls `/health`
- THEN the response includes those channel names and the bundle version
