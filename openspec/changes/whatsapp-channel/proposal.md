# Proposal: whatsapp-channel

## Intent

Añadir el primer canal externo de beta: WhatsApp Cloud API. El adaptador MUST traducir
mensajes entrantes al contrato `/run` existente y enviar respuestas de texto sin introducir
semántica propia al flujo. Verificación de webhooks, firma, deduplicación e idempotencia son
obligatorias antes de declarar beta estable.

## Scope

### In Scope
- Integración exclusiva con WhatsApp Cloud API (Meta).
- Webhook `GET` (verificación) y `POST` (mensajes) con validación de firma `X-Hub-Signature-256`.
- Deduplicación por `message.id` y correlación de sesión estable por remitente/conversación.
- Envío de respuestas de texto vía Graph API usando secretos referenciados por nombre.
- Extensión standalone: ruta webhook + env vars documentadas; manifest channel `whatsapp`.
- Pruebas contractuales con fixtures firmados sin llamar a Meta en CI.

### Out of Scope
- WhatsApp On-Premises, BSPs alternativos, SMS o telefonía.
- Media rica (imágenes, audio, plantillas marketing) en beta inicial.
- Human-in-the-loop, agent handoff, streaming de tokens al usuario.
- Vault de secretos en standalone (env del operador).

## Capabilities

### New Capabilities
- `whatsapp-channel`: adaptador webhook/envío para WhatsApp Cloud API.

### Modified Capabilities
- `standalone-deployable-app`: servir canal `whatsapp` además de `api`/`webchat`.
- `export-import-bundle`: manifest declara channel `whatsapp` cuando corresponda.
- `run-endpoint`: correlación de sesión desde identificador WhatsApp.

## Approach

Módulo `whatsapp` en standalone-runtime (y opcionalmente runtime-api hosted post-beta):
webhook FastAPI router, verificador HMAC, store de idempotencia en memoria con TTL acotado
(beta) o interfaz swappable. Mensaje texto entrante → `RunRequest.input.text` +
`sessionId` derivado. Salida `RunResult.output.text` → POST Graph messages. Errores de envío
MUST registrarse con redacción; retries acotados con backoff para 429/5xx.

## Affected Areas

| Módulo | Cambio |
|---|---|
| `apps/standalone-runtime` | router webhook, cliente Graph, idempotencia |
| `packages/export-import` | manifest channel `whatsapp` |
| `docs/` | configuración Meta, env vars, rollback |
| `openspec/specs/` | delta run-endpoint session semantics |

## Risks

- Replays de webhook: idempotencia obligatoria por message id.
- Firma inválida: rechazar 401/403 sin ejecutar flujo.
- Rate limits Meta: retries acotados; no loops infinitos.
- Secretos en logs: redactar tokens y payloads completos en debug.

## Rollback Plan

Deshabilitar router webhook vía env `WHATSAPP_ENABLED=false` o redeploy sin el adaptador.
Bundles con channel `whatsapp` dejan de cargarse si el runtime no lo sirve — operador vuelve a
imagen/tag anterior o bundle sólo `api`/`webchat`.

## Dependencies

- `standalone-deployable-app` operativo con `/run` estable.
- Secretos `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_PHONE_NUMBER_ID` (nombres
  documentados; valores vía env).

## Success Criteria

- [ ] Verificación webhook Meta exitosa con token configurado.
- [ ] Mensaje duplicado no ejecuta el flujo dos veces.
- [ ] Firma inválida rechazada sin `/run`.
- [ ] Respuesta texto enviada tras `status: success`.
- [ ] CI pasa con fixtures firmados sin red a Meta.
