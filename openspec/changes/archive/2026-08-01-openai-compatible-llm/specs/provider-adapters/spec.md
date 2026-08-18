# Delta for Provider Adapters

## MODIFIED Requirements

### Requirement: Provider Resolution by config.provider

LLM adapters MUST resolve via the registry keyed by `config.provider`. The **default production registry** MUST route any LLM `provider` string to the OpenAI-compatible Chat Completions adapter (`OpenAiLlmAdapter`), which uses `baseUrl` and `apiKeyEnvVar` from config. An injected strict registry (plain mapping without the key) MUST still yield a graceful execution error for unknown providers. Unrecognized STT/TTS providers keep prior fail-closed behavior.
(Previously: any unrecognized LLM provider failed; only `openai` was registered.)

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
