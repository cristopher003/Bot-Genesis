# Design: openai-compatible-llm

## Technical Approach

### Runtime resolution

Introduce `OpenAiCompatibleLlmMap(Mapping[str, LlmAdapter])`:
- Holds optional exact overrides + a shared `OpenAiLlmAdapter` fallback.
- `__contains__` / `get` / `__getitem__`: override hit → override; else → fallback adapter.
- `DEFAULT_LLM_ADAPTERS = OpenAiCompatibleLlmMap()` (optionally seed override key `"openai"` to same instance for clarity).
- `AdapterRegistry.llm` default factory uses that map (not a plain `dict` copy that would lose fallback behavior).

`AdapterRegistry.resolve_llm(provider: str) -> LlmAdapter | None`:
- Returns `self.llm.get(provider)` for any Mapping.
- Plain `dict` without key → `None` → existing `ProviderNotFoundError` in `execute_llm`.

`execute_llm` calls `ctx.adapters.resolve_llm(config.provider)`.

### Studio presets

Table-driven presets in `NodePropertiesPanel` / small helper:
| Preset | provider | baseUrl | apiKeyEnvVar |
|---|---|---|---|
| openai | openai | (omit) | OPENAI_API_KEY |
| azure-openai | azure-openai | https://YOUR_RESOURCE.openai.azure.com/openai/v1 | AZURE_OPENAI_API_KEY |
| ollama | ollama | http://host.docker.internal:11434/v1 | OLLAMA_API_KEY |
| openrouter | openrouter | https://openrouter.ai/api/v1 | OPENROUTER_API_KEY |
| groq | groq | https://api.groq.com/openai/v1 | GROQ_API_KEY |
| custom | (user) | (user) | (user) |

Selecting a preset patches `node.data`. Help text: API must speak OpenAI Chat Completions.

### File Changes

| File | Action |
|---|---|
| `packages/flow-executor/python/flow_executor/adapters/__init__.py` | Modify |
| `packages/flow-executor/python/flow_executor/nodes/llm.py` | Modify |
| `packages/flow-executor/tests/test_nodes_llm.py` | Modify |
| `packages/flow-executor/tests/test_adapters_llm_map.py` | Create (optional if covered in test_nodes_llm) |
| `apps/studio-web/app/components/studio/NodePropertiesPanel.tsx` | Modify |
| `apps/studio-web/test/studio-editor.test.tsx` | Modify |
| `docker-compose.yml` | Comment on provider env vars |
| OpenSpec deltas | Create |

## Risks

| Risk | Mitigation |
|---|---|
| Native Anthropic API mistaken for compatible | Help text + Custom docs |
| Ollama needs dummy API key | Preset sets `OLLAMA_API_KEY`; adapter already requires a key string |
| Tests accidentally use fallback map | Keep injecting plain dicts in tests |
