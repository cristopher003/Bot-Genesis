# Delta for Studio Web

## ADDED Requirements

### Requirement: Presets LLM OpenAI-compatible

El inspector LLM MUST ofrecer presets (OpenAI, Azure OpenAI, Ollama, OpenRouter, Groq, Custom) que rellenen `provider`, `baseUrl` (si aplica) y sugieran `apiKeyEnvVar`. MUST indicar que el endpoint debe ser compatible con OpenAI Chat Completions. Custom MUST permitir editar `provider` y `baseUrl` libremente.

#### Scenario: Preset OpenRouter rellena config

- GIVEN un nodo `llm` seleccionado
- WHEN el usuario elige el preset OpenRouter
- THEN `node.data` incluye `provider: openrouter`, `baseUrl` de OpenRouter y `apiKeyEnvVar: OPENROUTER_API_KEY`

#### Scenario: Preset Ollama rellena config

- GIVEN un nodo `llm` seleccionado
- WHEN el usuario elige el preset Ollama
- THEN `node.data` incluye `provider: ollama`, un `baseUrl` local tipico y una variable de API key sugerida
