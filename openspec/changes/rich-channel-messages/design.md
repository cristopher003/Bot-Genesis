# Design: rich-channel-messages

- Nodo `channel_response` → `outbound_messages` + `current_text` fallback.
- `RunResult.output.messages` additive.
- WA `send_channel_message` mapea text/interactive/media.
- Inbound interactive → `input.text = reply.id`.
