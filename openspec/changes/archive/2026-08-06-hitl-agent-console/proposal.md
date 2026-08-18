# Proposal: hitl-agent-console

## Intent

Permitir a un operador/humano en **Studio** reanudar un flujo pausado en
`await_external` (`status: waiting`) sin llamar a la API a mano — usando el
contrato ya existente de resume (`sessionId` + `variables`).

## Scope

### In Scope

- Panel “Agente / Resume” en el playground cuando `result.status === "waiting"`
- Campos: reason/token (read-only), JSON de variables (default `_awaitExternal: false` + `externalResult`), texto ack
- Botón Resume → `draft/run` con mismo `playgroundSessionId` + `variables`
- Extender `controlPlane.runDraft` para aceptar `variables`
- Tipar DTO CP `variables` como JSON (`Record<string, unknown>`)
- Docs + tests Studio
- Roadmap #15 DONE

### Out of Scope

- Cola / listado de sesiones waiting en runtime (API nueva)
- Asignación de agentes, roles HITL, CRM
- Alias `/resume`, cambios al nodo `await_external`
- Webchat/WhatsApp agent UI

## Capabilities

### Modified Capabilities

- `studio-web`: playground resume HITL para `await_external`
- `control-plane-crud`: DTO/client aceptan `variables` JSON en draft/run (ya reenviaban)

## Approach

Reutilizar `POST /bots/:botId/draft/run`. UI aparece solo en waiting. Defaults
seguros para variables de resume. “Nueva conversación” sigue abandonando la espera.

## Rollback

Quitar panel Resume y el parámetro `variables` del client; vuelve a waiting solo informativo.

## Success Criteria

- [x] Tras waiting, Resume envía sessionId + variables y obtiene nuevo RunResult
- [x] Defaults incluyen `_awaitExternal: false`
- [x] Sin cola multi-sesión documentado como out of scope
- [x] Tests Studio + docs/roadmap
