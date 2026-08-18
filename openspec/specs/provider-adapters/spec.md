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

LLM adapters MUST resolve via the registry keyed by `config.provider`. The **default production registry** MUST route any LLM `provider` string to the OpenAI-compatible Chat Completions adapter (`OpenAiLlmAdapter`), which uses `baseUrl` and `apiKeyEnvVar` from config. An injected strict registry (plain mapping without the key) MUST still yield a graceful execution error for unknown providers. Unrecognized STT/TTS providers keep prior fail-closed behavior.

#### Scenario: Known provider resolves to its adapter

- GIVEN a node `config.provider == "openai"` and the default registry
- WHEN the node dispatches
- THEN the OpenAI-compatible LLM adapter is invoked

#### Scenario: Arbitrary LLM provider uses OpenAI-compatible transport

- GIVEN the default production LLM registry and `config.provider` such as `openrouter`, `groq`, `ollama`, or a custom id
- WHEN the LLM node dispatches
- THEN the OpenAI-compatible adapter is invoked (no `ProviderNotFoundError` solely for the provider id)

#### Scenario: Strict injected registry unknown provider fails gracefully

- GIVEN `AdapterRegistry(llm={"openai": <adapter>})` without other keys
- WHEN a node uses `config.provider` absent from that mapping
- THEN `ExecutionResult(status="error", ...)` is returned (or node raises `ProviderNotFoundError` caught by the executor)
- AND no exception propagates to the HTTP caller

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
