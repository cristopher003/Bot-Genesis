# Delta for Flow Execution

## MODIFIED Requirements

### Requirement: LLM provider dispatch

The `llm` node MUST resolve its adapter through `AdapterRegistry.resolve_llm(config.provider)` (or equivalent). With the default registry, any provider id MUST be executable via the OpenAI-compatible adapter using `baseUrl`/`apiKeyEnvVar`.

#### Scenario: Non-openai provider id executes with default registry

- GIVEN a flow with an `llm` node whose `provider` is `openrouter` (or similar) and the default `AdapterRegistry`
- WHEN the node runs with a test double replacing only the transport/adapter via overrides on the compatible map OR a Fake registered under that provider
- THEN dispatch does not fail with provider-not-found solely due to the provider string
