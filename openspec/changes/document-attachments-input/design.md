# Design: document-attachments-input

- `RunRequest.input.attachments[]` metadata.
- `aexecute(..., input_attachments=)` → `variables._attachments`.
- WA document/image/audio/video → attachments + caption/text placeholder.
- `fetch_media` disponible para operadores/http_tool; blobs no en session store.
