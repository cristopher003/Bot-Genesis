# Proposal: rich-channel-messages

## Intent

Salida estructurada de canal (texto / interactive button|list / media) sin
acoplar el lienzo a WhatsApp. El adaptador traduce `ChannelMessage` → Graph API.

## Scope

- Nodo `channel_response` + `FlowState.outbound_messages`
- `RunResult.output.messages[]` (additive; `text` sigue como fallback)
- WA: enviar interactive/media; inbound interactive → `input.text` = id
- Studio form básico; tests contractuales con MockTransport

## Out of Scope

- Plantillas marketing Meta, stickers, reactions
- Documentos inbound (prioridad 5)

## Success Criteria

- [x] Flujo con `channel_response` buttons produce `output.messages`
- [x] Worker WA envía interactive o cae a text
- [x] Inbound button_reply alimenta switch vía texto
