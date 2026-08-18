# Proposal: document-attachments-input

## Intent

Adjuntos como input horizontal (`input.attachments`) + metadata en
`variables._attachments`. WA descarga media por id; el flujo usa
`http_tool`/switch — sin parser de CV embebido.

## Scope

- `RunRequest.input.attachments[]` additive
- Seed en execute → `variables._attachments`
- WA inbound document/image (+ caption como text)
- `graph_client.fetch_media` (tests con mock)
- Fail-closed si media no descargable (mensaje genérico)

## Out of Scope

- OCR/parseo de PDF en el runtime
- Persistencia de blobs en session store
- Upload playground Studio (v1: API/WA)

## Success Criteria

- [x] `/run` con attachments pobla `_attachments`
- [x] WA document → run_bundle con attachment meta
- [x] Suites verdes
