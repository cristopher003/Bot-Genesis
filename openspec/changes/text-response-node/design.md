# Design: text-response-node

## Product constraints

- Capacidad horizontal: texto fijo/plantilla sirve a cualquier dominio/canal.
- No requiere proveedor LLM ni secretos.
- Paridad hosted (draft playground) y standalone (`POST /run`).

## Technical Approach

Nuevo tipo de nodo `text_response` que **solo** escribe `current_text` resolviendo
`config.template` con el scope canónico de plantillas:

| Placeholder | Origen |
|-------------|--------|
| `{{input}}` | `input_text` del turno |
| `{{text}}` | `current_text` entrante |
| `{{variables.X}}` / `{{X}}` | mapa `variables` (legacy top-level) |

El grafo sigue terminando en `chat_output` (passthrough). El autor encadena
`… → text_response → chat_output` (o `text_response` antes de TTS, etc.).

## Architecture Decisions

| Decisión | Elección | Razón |
|---|---|---|
| Nombre del tipo | `text_response` | Claro vs `chat_output` (terminal) |
| Schema bump | Ninguno (2026-01/02) | No es branching; aditivo por tipo libre |
| Config | `{ template: string }` | Mínimo; reutiliza motor de plantillas |
| Unresolved | Fail-closed | Paridad con `http_tool` / `llm` |
| Categoría palette | `output` | Mensaje al usuario; no lógica/control |
| Ports | `text` → `text` | Compatible con cadenas lineales tipo llm |
| Markdown/HTML | Texto plano | Canal decide formato; no render Studio |

## Config contract

```json
{
  "template": "Hola {{variables.name}}. Escribe 1 o 2."
}
```

- `template` required, string, `minLength: 1`.
- `additionalProperties: false`.
- Canvas: `node.data` = mismo shape; compiler copia a `config`.

## Runtime

```
execute_text_response(node, state, ctx):
  template = node.config["template"]  # schema-validated
  scope = build_template_scope(input_text, current_text, variables)
  return {"current_text": resolve_template(template, scope, where=f"node:{id}.template")}
```

Errores de config ausente/tipo → `ConfigValidationError` (o equivalente del nodo).
`UnresolvedVariableError` → mapeado a `ExecutionResult.status=error` por el wrapper.

## Studio UX

- Paleta: “Text Response”.
- Form: textarea `Plantilla` + hint de placeholders.
- Seed al añadir: `{ template: "Hola" }`.
- No bump a 2026-02 al añadir el nodo.

## Example impact

`examples/multi-turn-menu`: en cada rama, insertar `text_response` con plantilla
fija (bienvenida / eco de opción / despedida) antes de `chat_output`, en lugar
de depender del eco de `input_text`.

## Testing

| Capa | Cobertura |
|------|-----------|
| Schema | fixture válido/inválido (template vacío, extra props) |
| Executor | literal, placeholders, unresolved, variables anidadas |
| Studio | form escribe `data.template`; seed por defecto |
| Ejemplo | bundle menú responde texto fijo en turno 1 |

## Rollback

Revertir commit(s) del change; no hay migración DB. Bundles ya exportados con
el nodo requieren re-export sin él o pin de runtime anterior.
