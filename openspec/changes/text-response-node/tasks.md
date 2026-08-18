# Tasks: text-response-node

## 1. Contratos schema + registry

- [x] 1.1 Añadir `$defs/textResponseConfig` y `allOf` en `canvas.schema.json` y `flow.ir.schema.json`
- [x] 1.2 Regenerar tipos TS (`pnpm codegen` en flow-schema) si aplica
- [x] 1.3 Registrar `text_response` en `BASE_NODE_DEFINITIONS` (`configForm: "text-response"`)
- [x] 1.4 Fixtures válidos/inválidos + tests schema/validators
- [x] 1.5 Actualizar test de conteo en `node-definitions` (9 → 10)

## 2. Runtime executor

- [x] 2.1 Implementar `execute_text_response` con templating compartido
- [x] 2.2 Registrar en `NODE_EXECUTORS`
- [x] 2.3 Tests unitarios (literal, `{{input}}`/`{{variables.x}}`, unresolved)

## 3. Studio

- [x] 3.1 `defaultDataFor("text_response")` → `{ template: "Hola" }`
- [x] 3.2 Formulario textarea en `NodePropertiesPanel`
- [x] 3.3 Test mínimo del form / seed

## 4. Ejemplo + docs

- [x] 4.1 Actualizar `examples/multi-turn-menu` con `text_response` por rama
- [x] 4.2 Mencionar el nodo en `docs/manual-usuario.md` (breve)
- [x] 4.3 Actualizar roadmap post-beta: prioridad 1 en curso / hecha

## 5. Verificación

- [x] 5.1 pytest flow-executor (nuevo + regresión)
- [x] 5.2 vitest node-definitions + flow-schema (+ studio si toca)
- [x] 5.3 `verify-report.md` PASS/WARNINGS
