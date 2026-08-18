# Design: whatsapp-channel

## Technical Approach

WhatsApp Cloud API envía webhooks JSON a `POST /webhooks/whatsapp`. En `GET`, Meta valida
`hub.mode`, `hub.verify_token` y `hub.challenge`. En `POST`, el servicio verifica
`X-Hub-Signature-256` con `WHATSAPP_APP_SECRET`, extrae mensajes de texto, deduplica por
`messages[].id`, construye `sessionId` estable (`whatsapp:<phone_number_id>:<from>`) e invoca
el mismo `run_bundle()` que API/webchat. La respuesta assistant se envía con
`POST /{phone-number-id}/messages` usando `WHATSAPP_ACCESS_TOKEN`.

## Architecture Decisions

| Decisión | Elección | Razón |
|---|---|---|
| Proveedor | WhatsApp Cloud API only | Alcance beta |
| Idempotencia | TTL store in-memory beta | Simple; documentar límites |
| Session | Derivada de remitente + phone_number_id | Correlación estable |
| Contenido | Texto entrante/saliente | MVP canal |
| Ubicación | standalone-runtime primero | Beta export-first |

## Data Flow

```mermaid
sequenceDiagram
  participant M as Meta WhatsApp
  participant W as webhook router
  participant I as idempotency store
  participant R as run_bundle
  participant G as Graph API client
  M->>W: POST webhook (signed)
  W->>W: verify HMAC
  W->>I: check message.id
  alt duplicate
    I-->>W: skip
    W-->>M: 200 ACK
  else new message
    I-->>W: accept
    W->>R: RunRequest(input.text, sessionId)
    R-->>W: RunResult
    W->>G: send text message
    G-->>M: delivery
    W-->>M: 200 ACK
  end
```

## Interfaces

Environment (names only in docs/manifest):
- `WHATSAPP_ENABLED` (default false until configured)
- `WHATSAPP_VERIFY_TOKEN`
- `WHATSAPP_APP_SECRET`
- `WHATSAPP_ACCESS_TOKEN`
- `WHATSAPP_PHONE_NUMBER_ID`

HTTP:
- `GET /webhooks/whatsapp` — verification handshake.
- `POST /webhooks/whatsapp` — inbound events; MUST ACK 200 quickly even on handler errors after logging.

Graph outbound (simplified):
```json
{
  "messaging_product": "whatsapp",
  "to": "<wa_id>",
  "type": "text",
  "text": { "body": "<assistant reply>" }
}
```

## Modules and Files

| File | Acción |
|---|---|
| `apps/standalone-runtime/src/standalone_runtime/whatsapp/router.py` | Webhook routes |
| `apps/standalone-runtime/src/standalone_runtime/whatsapp/signature.py` | HMAC verify |
| `apps/standalone-runtime/src/standalone_runtime/whatsapp/idempotency.py` | Dedup store |
| `apps/standalone-runtime/src/standalone_runtime/whatsapp/graph_client.py` | Outbound send |
| `apps/standalone-runtime/tests/test_whatsapp_*.py` | Signed fixtures |
| `apps/standalone-runtime/src/standalone_runtime/loader.py` | Allow channel `whatsapp` |

## Rollout and Rollback

Feature flag `WHATSAPP_ENABLED`. Rollback: disable flag or remove router include; redeploy.
Document that in-flight messages may retry from Meta — idempotency MUST hold after rollback
only while TTL store retains ids.

## Testing Strategy

| Capa | Qué | Cómo |
|---|---|---|
| Unit | signature verify | pytest with known secret/body |
| Unit | idempotency TTL | duplicate message id |
| Contract | webhook payload fixtures | no network |
| Integration | webhook → run → outbound mock | TestClient + respx/httpx mock |
| Negative | bad signature | 401/403, no run |
