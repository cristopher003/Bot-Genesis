# Design: playground-attachments

## Approach

El playground de Studio ya prueba turnos de texto vía `POST /bots/:id/draft/run`.
Para ejercitar `variables._attachments` (change `document-attachments-input`) sin
WhatsApp ni object storage:

1. File picker en el composer → metadata local (`id`, `mimeType`, `filename`,
   `sizeBytes`, `source: "inline"`).
2. `controlPlane.runDraft` incluye `input.attachments` cuando hay selección.
3. Control Plane DTO + drafts/versions forward al Runtime `RunRequest`.
4. Si el texto está vacío, el playground usa `filename` (o un placeholder) como
   `input.text` para cumplir el contrato mínimo de texto.

## Decisions

| Decisión | Motivo |
|----------|--------|
| Solo metadata, no bytes | Misma forma que el canal; evita storage/OCR en Studio |
| Máx. 5 archivos | Suficiente para prueba; alinea con límites típicos de canal |
| Misma sesión playground | Adjuntos + multi-turno se prueban juntos |

## Non-goals

- Subida a S3 / blob store
- Preview OCR o extracción de CV en Studio
