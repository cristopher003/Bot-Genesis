# Proposal: standalone-deployable-app

## Intent

Convertir el runtime de bundle existente en una aplicación desplegable de beta que exponga
API y webchat sobre un único bundle exportado, operable sin Control Plane ni PostgreSQL.
Hosted y standalone MUST producir el mismo resultado para el mismo bundle y entrada (ADR-0002).

## Scope

### In Scope
- Servicio FastAPI persistente (`apps/standalone-runtime`) con carga fail-closed al arranque.
- Canales beta: `POST /run` (API) y webchat estático en `/`.
- `GET /health` con identidad del bundle, versión y canales declarados.
- Configuración por entorno (variables `requiredEnv`, puerto, `BUNDLE_DIR`).
- Imagen Docker mínima, compose de demostración y smoke de instalación limpia.
- Rechazo explícito de `flowIr` y `secretOverlay` en standalone (env vars del operador).

### Out of Scope
- Vault de secretos integrado (sigue `.env` del operador).
- Multi-bundle, hot-reload de bundle, autoscaling enterprise.
- Canales WhatsApp u otros externos (change `whatsapp-channel`).
- TLS terminación, service mesh, paneles de observabilidad avanzados.

## Capabilities

### New Capabilities
- `standalone-deployable-app`: aplicación desplegable con API, webchat y health.

### Modified Capabilities
- `export-import-bundle`: manifest declara canales servidos y compatibilidad de runtime.
- `run-endpoint`: contrato `/run` en standalone vs hosted.

## Approach

Reutilizar `load_bundle()` como compuerta de arranque; `create_app(bundle_dir)` expone
webchat + `/run` + `/health`. Webchat MUST llamar a la misma API local. El loader valida
cuatro JSON, equivalencia canvas/flow, env requeridas y canales soportados (`api`, `webchat`).
CLI legacy (`validate`, `run`) MAY coexistir; la beta documenta el servicio HTTP como camino
principal de despliegue.

## Affected Areas

| Módulo | Cambio |
|---|---|
| `apps/standalone-runtime` | `server.py`, webchat estático, loader, Dockerfile |
| `docker-compose.bundle.yml` | smoke desplegable |
| `examples/exported-bot/` | bundle de referencia |
| `packages/export-import` | manifest `channels`, `runtime.minVersion` |
| `docs/` | quickstart de despliegue standalone |

## Risks

- Bundle incompatible bloquea arranque: health 503 hasta bundle válido; documentar rollback de imagen.
- Divergencia hosted/standalone: ejecutor compartido `flow_executor.execute`.
- Secretos en imagen: sólo nombres en manifest; valores vía env en runtime.

## Rollback Plan

Volver a imagen/tag anterior; montar bundle previo compatible. Sin migraciones de datos.
Deshabilitar servicio HTTP y usar CLI one-shot si fuera necesario.

## Dependencies

- Export-import bundle, runtime MVP, deterministic-http-tools y state-and-branching según
  revisión del bundle exportado.

## Success Criteria

- [ ] Imagen limpia arranca, `/health` 200 con metadatos del bundle.
- [ ] Webchat y `POST /run` devuelven la misma salida para la misma entrada.
- [ ] Bundle con canal no soportado falla en load con diagnóstico claro.
- [ ] Paridad de resultado hosted vs standalone en fixture compartido.
- [ ] Smoke Docker documentado pasa en CI o script manual registrado.
