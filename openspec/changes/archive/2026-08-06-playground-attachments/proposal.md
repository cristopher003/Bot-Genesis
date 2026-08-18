# Proposal: playground-attachments

## Intent

Permitir adjuntar archivos (metadata) en el playground de Studio para probar
flujos con `variables._attachments` sin WhatsApp real.

## Scope

- UI playground: file picker → `input.attachments[]` (id, mimeType, filename, sizeBytes, source)
- `runDraft` / DTO CP reenvían attachments al runtime
- Si el texto está vacío y hay adjunto, usar filename como `input.text`
- Tests Studio + CP

## Out of Scope

- Subir bytes al servidor / object storage
- OCR en playground
