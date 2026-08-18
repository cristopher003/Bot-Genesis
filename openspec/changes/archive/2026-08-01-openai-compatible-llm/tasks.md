# Tasks: openai-compatible-llm

## Phase 1: Runtime

- [x] 1.1 Implementar `OpenAiCompatibleLlmMap` y usarlo como `DEFAULT_LLM_ADAPTERS` en `packages/flow-executor/python/flow_executor/adapters/__init__.py`.
- [x] 1.2 Añadir `AdapterRegistry.resolve_llm` y usarlo en `packages/flow-executor/python/flow_executor/nodes/llm.py`.
- [x] 1.3 Ampliar `packages/flow-executor/tests/test_nodes_llm.py` (o test dedicado) para providers arbitrarios con mapa por defecto y fallo con dict estricto.

## Phase 2: Studio

- [x] 2.1 Añadir presets LLM al inspector en `NodePropertiesPanel.tsx` con texto de ayuda OpenAI-compatible.
- [x] 2.2 Vitest: presets OpenRouter y Ollama persisten `node.data` esperado.

## Phase 3: Docs y cierre

- [x] 3.1 Comentario breve en `docker-compose.yml` sobre env vars de proveedores LLM.
- [x] 3.2 Verificar suites y archivar el change.
