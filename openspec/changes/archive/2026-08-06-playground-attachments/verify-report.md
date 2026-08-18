# Verify report: playground-attachments

**Fecha:** 2026-08-06  
**Resultado:** PASS

## Evidencia

| Suite | Resultado |
|-------|-----------|
| studio-web `control-plane-client.test.ts` + `studio-flow.test.tsx` | 23/23 |
| control-plane-api `bot-drafts.service.spec.ts` | 6/6 |

## Criterios

- [x] File picker → lista de metadata en playground
- [x] `runDraft` incluye `input.attachments` (sin bytes)
- [x] Texto vacío + adjunto → `input.text` = filename
- [x] CP drafts reenvía attachments al Runtime `RunRequest`
