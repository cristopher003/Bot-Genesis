# Proposal: text-response-node

## Product framing

Bot Genesis es una herramienta **general** para bots simples y flujos comerciales
complejos. Muchos bots no necesitan LLM: menús, FAQ, confirmaciones y mensajes
fijos deben poder modelarse en el lienzo. Ver
[`docs/product-vision.md`](../../../docs/product-vision.md).

## Intent

Permitir que un autor escriba **respuestas de texto fijas o plantilladas**
(`{{variables.*}}`, `{{input}}`, `{{text}}`) que fijan `current_text` **sin**
nodo LLM ni eco del mensaje del usuario.

Hoy `chat_output` solo pasa el texto; sin LLM/HTTP el bot “responde” con la
entrada. Eso bloquea menús y FAQ legibles en Studio draft y en standalone.

## Scope

### In Scope

- Nodo FlowIR/Canvas `text_response` con `config.template` (string).
- Resolución fail-closed con el templating compartido (`templating.py`).
- Registro en `node-definitions`, schemas Canvas/FlowIR, Studio (paleta + form).
- Disponible en `schemaVersion` 2026-01 y 2026-02 (no es nodo de control).
- Ejemplo/docs: actualizar menú multi-turno (o fixture) para respuestas fijas.
- Pruebas: unit executor, schema fixtures, form Studio básico.

### Out of Scope

- `delay` / `merge` / loops / subflujos (prioridad 2–3).
- Listas/botones WhatsApp, media, adjuntos (prioridad 4–5).
- Nodo SQL/`db_query`, LLM opcional, i18n, Markdown renderizado en canal.
- Bump a FlowIR 2026-03.

## Capabilities

### New Capabilities

- `text-response`: nodo que materializa texto/plantilla en `current_text`.

### Modified Capabilities

- `flow-execution`: dispatch de `text_response` en `NODE_EXECUTORS`.
- `canvas-flow-compiler`: compila `data.template` → `config.template`.
- `studio-web`: paleta + formulario de plantilla.
- `export-import-bundle`: bundles con `text_response` válidos (vía schema).

## Approach

1. Contrato: `config: { template: string }` (`minLength: 1`, `additionalProperties: false`).
2. Executor: `build_template_scope` + `resolve_template` → `{"current_text": ...}`.
3. Placeholder sin resolver → error de nodo (fail-closed), igual que `http_tool`/`llm`.
4. Studio: form textarea; default seed `Hola`.

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `packages/flow-schema/schemas/*` | Modified | `$defs/textResponseConfig` + allOf |
| `packages/node-definitions` | Modified | registro `text_response` |
| `packages/flow-executor/.../nodes/` | New | `text_response.py` + dispatch |
| `apps/studio-web/...` | Modified | form + defaultData |
| `examples/multi-turn-menu/` | Modified | respuestas fijas por rama |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Confundir con `chat_output` | Med | Docs: output terminal vs materializar texto |
| Templates rotos en prod | Low | Fail-closed + tests de unresolved |

## Rollback Plan

Quitar executor/registry/schema allOf; bundles con el nodo dejan de validar
(fail-closed). No migración de datos.

## Dependencies

- Templating existente (`packages/flow-executor/.../templating.py`).
- Sesiones multi-turno (opcional para ejemplos; no bloqueante).

## Success Criteria

- [ ] Autor puede responder menú/FAQ sin LLM en draft y standalone.
- [ ] Placeholder inválido falla el turno con error atribuible al nodo.
- [ ] Suites schema + executor + Studio verdes con el nuevo tipo.
