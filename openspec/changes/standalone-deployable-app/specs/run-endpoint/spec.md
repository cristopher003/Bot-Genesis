# Delta for Run Endpoint

## ADDED Requirements

### Requirement: Standalone run endpoint parity

Standalone `POST /run` MUST accept the same `RunRequest`/`RunResult` wire shape as
`runtime-api` except that `flowIr` and `secretOverlay` MUST be omitted. Execution MUST use
the bundle loaded at startup. Error semantics (`status: error` in body with HTTP 200) MUST
match hosted runtime.

#### Scenario: Successful standalone run

- GIVEN a loaded bundle and valid `RunRequest` with matching `flowId` and `version`
- WHEN `/run` is invoked
- THEN HTTP 200 returns `RunResult` with the same shape as hosted runtime

#### Scenario: Missing required env fails before execute

- GIVEN a required env name listed in the bundle but unset in the process environment
- WHEN the service starts or `/run` is invoked after a failed startup gate
- THEN execution does not proceed with a partial configuration
- AND the failure names the missing variable only

## MODIFIED Requirements

### Requirement: Internal secretOverlay on RunRequest

`RunRequest` MAY include optional `secretOverlay` for the internal control-plane → runtime
hop. Standalone deployments MUST reject `secretOverlay` with HTTP 400 and MUST rely on process
env for secret resolution.

#### Scenario: Standalone rejects secretOverlay

- GIVEN a `/run` body with `secretOverlay`
- WHEN posted to standalone runtime
- THEN the API returns `400`
- AND no overlay is installed
