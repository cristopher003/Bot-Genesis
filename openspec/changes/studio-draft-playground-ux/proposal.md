# Proposal: Studio draft + playground UX

## Status

**Active — planned for beta** (Fase 4 en `docs/roadmap-beta-estable.md`). Sustituye el estado
«backlog only» decidido el 2026-08-01: el backend de draft/run/publish puede avanzar en
paralelo, pero la UX completa y las specs delta son gate antes de declarar la fase cerrada.

## Intent

Reducir fricción al iterar en Studio sin romper la inmutabilidad de `BotVersion`, y hacer
legible el playground sin volcar JSON crudo. El autor MUST poder editar un borrador mutable,
probar en playground org-scoped y publicar explícitamente cuando el flujo esté listo.

## Scope

### In Scope
1. **Borrador / working copy**: una fila mutable por bot (`bot_drafts`), separada de
   `bot_versions`. Edición autosave o guardado explícito de draft; export sólo desde versiones
   publicadas.
2. **Run de draft**: `POST /bots/:botId/draft/run` compila canvas→FlowIR temporal, adjunta
   `secretOverlay` del vault y NEVER crea `BotVersion`.
3. **Publicar**: `POST /bots/:botId/draft/publish` valida y crea nueva `BotVersion` inmutable
   vía `BotVersionsService.create`.
4. **Playground UX**: card principal con `status` + `output.text` (o error legible); JSON
   completo y `traceId` en panel «Detalles técnicos» colapsado.
5. Specs delta Studio + Control Plane; pruebas de aislamiento org e inmutabilidad de versiones.

### Out of Scope
- Agent/tool-calling, STT/TTS en playground, streaming de tokens.
- Cambiar ADR-0009 ni el vault de secretos.
- Ejecutar draft desde standalone o exportar draft como bundle.
- Sustituir SemVer server-assigned en publicación.

## Capabilities

### New Capabilities
- `studio-draft`: borrador mutable, run efímero y publicación explícita.

### Modified Capabilities
- `studio-web`: editor carga/guarda draft, playground sobre draft, UX de respuesta.
- `control-plane-crud`: rutas `/bots/:botId/draft/*` org-scoped.
- `studio-version-save`: publicación desde draft crea instantánea dual inmutable.

## Approach

Control Plane persiste `canvas` validado en `bot_drafts`. Run compila on-the-fly con
`version: 0.0.0` efímera en FlowIR (no persistida como versión). Studio carga draft al abrir
bot (o seed desde última versión publicada si no hay draft). Playground invoca draft run cuando
hay cambios sin publicar; tras publicar, selecciona la nueva versión. UI de respuesta prioriza
texto útil sobre depuración.

## Affected Areas

| Módulo | Cambio |
|---|---|
| `apps/control-plane-api/src/bot-drafts/` | API draft (puede existir parcialmente) |
| `apps/studio-web/` | carga draft, playground, publish, UX respuesta |
| `apps/studio-web/app/lib/control-plane-client.ts` | client draft/run/publish |
| DB migration | tabla `bot_drafts` si no existe |

## Risks

- Confundir draft con versión exportable: UI MUST distinguir «Borrador» vs versión publicada.
- Cross-org draft leak: assert bot in org antes de read/write.
- Publicar canvas inválido: misma validación que create de versión.

## Rollback Plan

Ocultar rutas draft en Studio y CP detrás de flag; continuar flujo «guardar versión antes de
probar». Tabla draft puede permanecer sin uso; no muta `bot_versions`.

## Dependencies

- Runtime MVP, org-secrets vault, studio guardado/validación existentes.
- Recomendado después de `standalone-deployable-app` en roadmap, pero SDD puede completarse antes.

## Success Criteria

- [ ] Editar y ejecutar playground sin crear versión intermedia.
- [ ] Publicar crea exactamente una BotVersion inmutable nueva.
- [ ] Playground muestra `output.text` prominente; JSON/trace en detalle colapsado.
- [ ] Cross-org draft/run devuelve 404; export no incluye draft.
- [ ] Vitest + tests CP verdes para draft/run/publish.
