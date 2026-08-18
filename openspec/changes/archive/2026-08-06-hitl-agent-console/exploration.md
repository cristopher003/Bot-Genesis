# Exploration: hitl-agent-console

## Exploration: hitl-agent-console

### Current State

`await_external` ya produce `status: waiting` + `awaitExternal` y resume vía
`POST /run` con `sessionId` + `variables` JSON. Studio muestra waiting/token
pero no ofrece UI de resume ni envía `variables` en `runDraft`. No hay API de
listado de sesiones waiting.

### Affected Areas

- `apps/studio-web/.../page.tsx` — panel Resume / Agent
- `apps/studio-web/app/lib/control-plane-client.ts` — `runDraft({ variables })`
- `apps/control-plane-api/.../run-bot-version.dto.ts` — tipar variables JSON
- docs/manual, roadmap #15
- tests studio-flow / control-plane-client

### Approaches

1. **Solo playground Resume** — Effort Low, cumple resume.
2. **Cola Agent con listado** — Effort High, sin store query hoy.
3. **Híbrido** — Resume real + panel “Agente” sobre la sesión playground.

### Recommendation

**Híbrido (3)** con núcleo = Resume en playground. Sin cola.

### Risks

- Sin listado multi-sesión; “Ejecutar” sin limpiar flag no reanuda bien.

### Ready for Proposal

Yes.
