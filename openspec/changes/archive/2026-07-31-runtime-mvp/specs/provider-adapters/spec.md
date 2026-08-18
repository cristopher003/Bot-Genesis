# Provider Adapters Specification

## Purpose

Defines the Protocol + registry contract for LLM/STT/TTS/HTTP-tool adapters consumed by `packages/flow-executor`: provider resolution by `config.provider`, env-var-name secret resolution (ADR-0009), unknown-provider failure semantics, and the fake-adapter test seam.

## Requirements

### Requirement: Adapter Protocol Per Capability

The system MUST define a Protocol per capability (LLM, STT, TTS) and a client contract for `http_tool`, with one concrete `openai`-backed implementation each for MVP. New providers MUST be addable without changing the compiler.

#### Scenario: Concrete adapter satisfies its Protocol

- GIVEN the `openai` LLM adapter
- WHEN it is used in place of the `LlmAdapter` Protocol
- THEN it satisfies the Protocol's method signature (e.g. `complete(messages, config)`)

### Requirement: Provider Resolution by config.provider

Adapters MUST be resolved via a registry (`ADAPTERS: dict[str, Adapter]`) keyed by `config.provider`. An unrecognized provider MUST NOT crash the process.

#### Scenario: Known provider resolves to its adapter

- GIVEN a node `config.provider == "openai"`
- WHEN the node dispatches
- THEN the `openai` adapter instance is invoked

#### Scenario: Unknown provider fails gracefully

- GIVEN a node `config.provider` with no registered adapter
- WHEN the node dispatches
- THEN `ExecutionResult(status="error", ...)` is returned
- AND no exception propagates to the caller

### Requirement: Secret Resolution via Env-Var Name (ADR-0009)

Secrets MUST be resolved at execution time from `os.environ[<name>]`, where `<name>` comes from an already-validated config field (`apiKeyEnvVar` for LLM/STT/TTS, `authEnvVar` for `http_tool`). The resolved secret value MUST NOT appear in any log line, span attribute, `ExecutionResult`, or error message.

#### Scenario: Resolved secret never appears in observability output

- GIVEN a valid `apiKeyEnvVar` name pointing to a real environment value
- WHEN the node executes and emits spans/logs
- THEN the environment variable's value does not appear in any span attribute or log line

#### Scenario: Missing env var produces an error without leaking

- GIVEN `apiKeyEnvVar` names an environment variable that is not set
- WHEN the node executes
- THEN `ExecutionResult(status="error", ...)` is returned
- AND the error message does not include any partial or guessed secret value

### Requirement: HTTP Tool Adapter Behavior

The `http_tool` node MUST build its request from `HttpToolProviderConfig` (`method`/`url`/`headers`/`timeoutMs`), substitute `{{variable}}` placeholders, and set `Authorization` from the resolved `authEnvVar`.

#### Scenario: HTTP tool call failure is not raised

- GIVEN an `http_tool` node whose configured endpoint returns a non-2xx status or a stubbed transport error
- WHEN the node executes
- THEN `ExecutionResult(status="error", ...)` is returned, not an exception

### Requirement: Fake Adapter Test Seam

The registry MUST support dependency-injected, Protocol-conforming fake adapters (`FakeLlmAdapter`/`FakeSttAdapter`/`FakeTtsAdapter`) and a stubbed `httpx` transport. Tests MUST NOT require real API keys or VCR cassettes.

#### Scenario: Full suite runs green with no provider credentials

- GIVEN CI with no `OPENAI_API_KEY` or any provider credential configured
- WHEN the adapter test suite runs using fake adapters
- THEN all tests pass
- AND no test depends on network access to a real provider
