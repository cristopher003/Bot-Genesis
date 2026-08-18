# Proposal: org-secrets-vault

## Intent

Un autor que solo usa el panel Studio no puede probar un LLM real sin que un operador inyecte API keys en el contenedor `runtime-api`. Este change añade un vault de secretos por organización (UI + API + cifrado at-rest) y un overlay request-scoped en el hop playground CP→runtime, sin romper ADR-0009 (canvas/export solo llevan nombres).

## Scope

### In Scope
- Tabla `organization_secrets` + cifrado AES-256-GCM (`SECRETS_MASTER_KEY`).
- API org-scoped write-only bajo `/organizations/me/secrets`.
- Pantalla Studio Ajustes → Secretos.
- `secretOverlay` en `RunRequest` (solo hop interno); `resolve_secret` con `contextvars`.
- Specs delta + tests.

### Out of Scope
- HashiCorp/AWS SM, rotación, RBAC por rol, mTLS S2S.
- Valores en canvas/export/`variables` públicas.
- Formalizar ADR-0009 en `docs/adr/`.
- Vault dentro del standalone (sigue `.env` del operador).

## Capabilities

### New Capabilities
- `org-secrets`: CRUD de secretos por organización + resolución en playground.

### Modified Capabilities
- `domain-model`: entidad `organization_secrets`.
- `control-plane-crud`: rutas de secretos.
- `studio-web`: página de ajustes/secretos.
- `provider-adapters`: `resolve_secret` overlay ∪ process env.
- `run-endpoint`: aceptación de `secretOverlay` interno.

## Approach

CP cifra y guarda valores. En `BotVersionsService.run`, descifra el vault de la org y adjunta `secretOverlay` al `RunRequest`. Runtime instala el overlay en un `ContextVar` antes de `execute()`; `resolve_secret` lo consulta primero. Studio nunca envía ni recibe valores en GET.

## Success Criteria

- [ ] Usuario crea `GEMINI_API_KEY` en Ajustes, configura nodo, playground resuelve sin Docker a mano.
- [ ] GET secrets nunca devuelve valores; export sin ciphertext.
- [ ] Suites CP, flow-executor y Studio verdes.
