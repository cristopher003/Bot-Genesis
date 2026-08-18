# Proposal: studio-node-properties

## Intent

Cerrar el hueco de Épica 4: Studio crea nodos proveedor con `data: {}`; al guardar, el control plane valida provider-contracts → `Invalid flowIr.nodes[...].config`. Falta el inspector para editar provider/model/systemPrompt/apiKeyEnvVar (y equivalentes) en UI y cumplir «configura un nodo» en `studio-web`.

## Scope

### In Scope
- Selección de nodo → panel de propiedades.
- Formularios tipados (required+optional) para `llm`, `stt`, `tts`, `http_tool` según schemas actuales.
- Persistencia en `canvas.nodes[].data` → FlowIR `config`.
- Validación cliente con `@bot-genesis/provider-contracts` antes de guardar.
- Defaults al añadir proveedor y/o bloqueo si faltan required.
- Vitest: editar config + save con LLM válido; UI en español.

### Out of Scope
- Agent/`bind_tools`; `logic-control-nodes`; generador JSON Schema genérico.
- Secret values en UI (solo nombres env, ADR-0009).
- Cambios a schemas provider-contracts salvo defaults UX mínimos.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `studio-web`: requisito de inspector; escenarios ADDED/MODIFIED de configurar nodo y save con config proveedor válida; `chat_input`/`chat_output` sin form (vacío OK).

## Approach

Extender `StudioEditor` (selección ya existe): panel lateral con forms por tipo, no generador genérico. Campos alineados a schemas 2026-01 (LLM: `schemaVersion`, `provider`, `model`, opc. prompt/temp/`apiKeyEnvVar`; STT/TTS/http_tool análogos). `onChange` escribe `node.data`. Al add, defaults mínimos (`schemaVersion`) o validar required en cliente pre-save. Chat I/O: sin form de provider.

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `apps/studio-web/.../StudioEditor.tsx` | Modified | Panel, forms, `node.data`, defaults |
| `apps/studio-web` tests | Modified | Edit config + save LLM válido |
| `.../bots/[botId]/page.tsx` | Possibly | Errores validación cliente |
| `packages/provider-contracts` | Unchanged | Consumir validators existentes |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Forms desalineados de schemas | Med | `validate*ProviderConfig` + campos desde schemas |
| Defaults engañosos | Low | Solo forma/required; no inventar modelos |
| PARTIAL UI se mantiene | Med | Vitest edit+save LLM |

## Rollback Plan

Revertir UI/tests en `apps/studio-web`. Sin migraciones ni cambios de schema/API.

## Dependencies

- `studio-mvp` (editor, compile, save, validación proveedor).
- Validators/schemas `@bot-genesis/provider-contracts`.

## Success Criteria

- [ ] Autor edita required de LLM/STT/TTS/http_tool desde el panel.
- [ ] Edits en `node.data` → compile → FlowIR `config`.
- [ ] Vitest verde para save con LLM válido; vacío de proveedor no pasa en silencio.
- [ ] Chat I/O sin form; solo nombres de env var (no secrets).
