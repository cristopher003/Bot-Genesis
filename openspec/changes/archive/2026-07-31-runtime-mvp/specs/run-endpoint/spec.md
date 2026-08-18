# Run Endpoint Specification

## Purpose

Defines the `/run` wire contract in `apps/runtime-api`: the `flowIr`-embedded `RunRequest`, `ExecutionResult -> RunResult` mapping, `traceId` propagation, and error-status semantics (errors are `200` with an error body, not `501`/`500`).

## Requirements

### Requirement: RunRequest Requires flowIr

`run-request.schema.json` MUST carry an optional `flowIr` field (additive, backward-compatible). The `/run` route MUST reject a request without `flowIr` at the route level.

#### Scenario: Request without flowIr is rejected

- GIVEN a `POST /run` body with no `flowIr` field
- WHEN the request is processed
- THEN the API responds `400`
- AND `execute()` is never invoked

#### Scenario: Request with flowIr proceeds to execution

- GIVEN a `POST /run` body with a schema-valid `flowIr`
- WHEN the request is processed
- THEN `flow_executor.execute()` is invoked with the built `FlowIr`

### Requirement: No Audio Field on RunRequest (Out-of-Scope Boundary)

`RunRequest.input` MUST remain `{text}` only. The schema MUST NOT define any audio-carrying field, enforcing the STT/TTS-not-reachable-via-HTTP boundary at the schema level, not by convention.

#### Scenario: Schema has no audio property

- GIVEN the generated `RunRequest` TS type and Pydantic model
- WHEN their `input` shape is introspected
- THEN no audio-related property exists on either side

### Requirement: ExecutionResult to RunResult Mapping

`/run` MUST map `ExecutionResult` to `RunResult` 1:1, including `trace_id -> traceId`. `RunResult`'s shape MUST remain unchanged by this feature.

#### Scenario: Successful execution maps output

- GIVEN `execute()` returns `ExecutionResult(status="success", output={"text": "hi"}, trace_id="abc")`
- WHEN `/run` builds its response
- THEN `RunResult.output.text == "hi"` and `RunResult.traceId == "abc"`

#### Scenario: Error execution still maps a full RunResult

- GIVEN `execute()` returns `ExecutionResult(status="error", error="adapter failed", trace_id="abc")`
- WHEN `/run` builds its response
- THEN `RunResult.status == "error"` and `RunResult.error` carries the message

### Requirement: Error-Status Semantics

`/run` MUST return HTTP `200` for both `status="success"` and `status="error"` results — the error is a body field, not an HTTP status. `/run` MUST NOT return `501`.

#### Scenario: Adapter failure yields HTTP 200 with error body

- GIVEN a flow whose LLM node's fake adapter is configured to fail
- WHEN `POST /run` executes that flow
- THEN the HTTP status is `200`
- AND the response body has `status: "error"`

### Requirement: TraceId Propagation

`RunResult.traceId` MUST equal the trace id of the root `flow.execute` span emitted during that execution.

#### Scenario: traceId matches the root span

- GIVEN an injected in-memory `SpanExporter`
- WHEN `POST /run` executes a flow
- THEN `RunResult.traceId` equals the exported root span's trace id
