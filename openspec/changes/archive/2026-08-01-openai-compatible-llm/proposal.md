# Proposal: openai-compatible-llm

## Intent

El runtime solo registra el adaptador LLM `openai`. Cualquier otro `config.provider` falla con `ProviderNotFoundError`, aunque el contrato `LlmProviderConfig` ya admite proveedores libres y `baseUrl`. Este change hace usable cualquier API compatible con OpenAI Chat Completions (OpenRouter, Groq, Ollama, Azure OpenAI, custom) sin adaptadores nativos adicionales.

## Scope

### In Scope
- Resolución LLM de producción: cualquier `provider` → `OpenAiLlmAdapter` (Chat Completions + `baseUrl` + `apiKeyEnvVar`).
- Preservar inyección de tests: un `dict` estricto sin clave sigue fallando.
- Presets en Studio (OpenAI, Azure OpenAI, Ollama, OpenRouter, Groq, Custom).
- Specs delta + tests pytest/Vitest.

### Out of Scope
- Adaptadores nativos Anthropic/Gemini.
- STT/TTS multi-proveedor.
- Agent/tool-calling, Cursor API keys.
- Cambios al JSON Schema de `LlmProviderConfig`.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `provider-adapters`: resolución LLM OpenAI-compatible universal en el registro por defecto.
- `flow-execution`: dispatch LLM usa resolución con fallback compatible.
- `studio-web`: presets LLM en el inspector.

## Approach

`DEFAULT_LLM_ADAPTERS` pasa a un `Mapping` que, para cualquier clave no sobreescrita, devuelve una instancia compartida de `OpenAiLlmAdapter`. Los tests siguen pasando `llm={"openai": fake}` (dict estricto). Studio añade presets que rellenan `provider`/`baseUrl`/`apiKeyEnvVar`.

## Success Criteria

- [ ] Provider `openrouter`/`groq`/`ollama`/`custom-x` no lanza `ProviderNotFoundError` con el registro por defecto.
- [ ] `AdapterRegistry(llm={"openai": fake})` + provider desconocido sigue fallando.
- [ ] Presets Studio escriben config esperada; Vitest y pytest verdes.
