# Tasks: whatsapp-channel

## Phase 1: Contracts
- [ ] 1.1 Specs delta: `whatsapp-channel`, `export-import-bundle`, `run-endpoint`, `standalone-deployable-app`.
- [ ] 1.2 Documentar env vars y configuración Meta (verify token, app secret, phone number id).
- [ ] 1.3 Fixtures webhook firmados en `apps/standalone-runtime/tests/fixtures/whatsapp/`.

## Phase 2: Webhook verification and security
- [ ] 2.1 Implementar `GET /webhooks/whatsapp` handshake con `WHATSAPP_VERIFY_TOKEN`.
- [ ] 2.2 Implementar verificación HMAC `X-Hub-Signature-256` en `POST`.
- [ ] 2.3 Pruebas negativas: firma inválida, token incorrecto — sin invocar `/run`.

## Phase 3: Inbound processing
- [ ] 3.1 Parsear mensajes de texto; ignorar tipos no soportados con ACK 200.
- [ ] 3.2 Idempotencia por `message.id` con TTL configurable.
- [ ] 3.3 Mapear a `RunRequest` con `sessionId` estable por remitente.

## Phase 4: Outbound send
- [ ] 4.1 Cliente Graph API para respuestas texto desde `RunResult.output.text`.
- [ ] 4.2 Retries acotados para 429/5xx; fail-closed con logs redactados.
- [ ] 4.3 Manejar `status: error` del flujo con mensaje genérico al usuario.

## Phase 5: Loader and manifest
- [ ] 5.1 Permitir channel `whatsapp` en loader cuando adaptador habilitado.
- [ ] 5.2 Derivar `requiredEnv` WhatsApp en export cuando el bot declare el canal.
- [ ] 5.3 Documentar rollback deshabilitando `WHATSAPP_ENABLED`.

## Phase 6: Integrated quality
- [ ] 6.1 Recorrido fixture webhook → run mock → outbound mock sin Meta real.
- [ ] 6.2 Ejecutar lint, typecheck, tests, build; crear `verify-report.md`.
- [ ] 6.3 Smoke manual con sandbox Meta documentado (fuera de CI).
