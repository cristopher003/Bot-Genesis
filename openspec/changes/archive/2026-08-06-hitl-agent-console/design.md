# Design: hitl-agent-console

## Technical Approach

Studio-only UX on top of existing resume contract. No new runtime endpoints.

## Architecture Decisions

### Decision: Playground-scoped agent panel

**Choice**: Resume UI for current playground session when `waiting`.
**Alternatives**: Full waiting-session queue.
**Rationale**: No list API; matches archived await-external non-goals.

### Decision: Default resume variables

**Choice**: Prefill
```json
{ "_awaitExternal": false, "externalResult": "aprobado" }
```
**Rationale**: Matches manual/docs; operator can edit.

### Decision: DTO variables as unknown JSON

**Choice**: `Record<string, unknown>` + `@IsObject()`.
**Rationale**: Align type with Ajv schema already in use.

## UI sketch

```
[Playground result: waiting]
Await: human_review · token abc…
── Agente (HITL) ──
Variables (JSON): [ textarea ]
Ack / mensaje: [ input ]
[ Reanudar espera ]
```

## File Changes

| Path | Change |
|------|--------|
| `control-plane-client.ts` | `variables` on runDraft |
| `page.tsx` | HITL panel + resume handler |
| `run-bot-version.dto.ts` | type unknown |
| tests + docs | coverage |

## Test Plan

- Client unit: body includes variables
- studio-flow: waiting → Resume calls runDraft with sessionId + variables
