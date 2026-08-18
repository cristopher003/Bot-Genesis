# Tasks: standalone-deployable-app

## Phase 1: Contracts
- [ ] 1.1 Specs delta: `standalone-deployable-app`, `export-import-bundle`, `run-endpoint`.
- [ ] 1.2 Documentar variables de entorno y manifest `channels`/`runtime.minVersion`.
- [ ] 1.3 Fixture `examples/exported-bot/` con canales `api` y `webchat`.

## Phase 2: Loader and startup gate
- [ ] 2.1 Verificar load fail-closed: schemas, equivalencia, env, canales soportados.
- [ ] 2.2 Verificar rechazo de bundle con canal no servido (p. ej. `whatsapp` antes de Fase 5).
- [ ] 2.3 Pruebas pytest de diagnósticos estructurados.

## Phase 3: HTTP service
- [ ] 3.1 Verificar `/health` con metadatos del bundle cargado.
- [ ] 3.2 Verificar `POST /run` rechaza `flowIr` y `secretOverlay` con 400.
- [ ] 3.3 Verificar 409 cuando `flowId`/`version` del request no coinciden con el bundle.

## Phase 4: Webchat channel
- [ ] 4.1 Servir webchat en `/` consumiendo `/run` local.
- [ ] 4.2 Mostrar error legible y opcional `traceId` en fallo.
- [ ] 4.3 Smoke manual o automatizado webchat → API.

## Phase 5: Packaging and parity
- [ ] 5.1 Dockerfile y `docker-compose.bundle.yml` con smoke documentado.
- [ ] 5.2 Comparar resultado hosted vs standalone en fixture compartido.
- [ ] 5.3 Ejecutar lint, typecheck, tests, build; crear `verify-report.md`.

## Phase 6: Rollback verification
- [ ] 6.1 Documentar procedimiento de rollback de imagen/tag.
- [ ] 6.2 Verificar arranque con bundle de revisión anterior compatible.
