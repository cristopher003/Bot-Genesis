# Tasks: studio-draft-playground-ux

## Phase 1: Contracts
- [ ] 1.1 Specs delta: `studio-web`, `control-plane-crud`, `studio-version-save`.
- [ ] 1.2 Confirmar schema/migración `bot_drafts` y tipos compartidos.
- [ ] 1.3 Actualizar proposal status y enlaces en roadmap.

## Phase 2: Control Plane draft API
- [ ] 2.1 Verificar `GET/PUT /bots/:botId/draft` con validación canvas + configs.
- [ ] 2.2 Verificar `POST .../draft/run` compila FlowIR efímero + secretOverlay; no persiste versión.
- [ ] 2.3 Verificar `POST .../draft/publish` delega en `BotVersionsService.create`.
- [ ] 2.4 Tests: cross-org 404, config inválida 400, publish exitoso 201.

## Phase 3: Studio draft lifecycle
- [ ] 3.1 Cargar draft al abrir bot; seed desde versión seleccionada si draft ausente.
- [ ] 3.2 Indicador «Borrador» vs versión publicada; acción Publicar versión.
- [ ] 3.3 Autosave o guardar borrador vía `PUT .../draft`.
- [ ] 3.4 Export deshabilitado o acotado a versión publicada únicamente.

## Phase 4: Playground UX
- [ ] 4.1 Ejecutar draft run cuando hay borrador no publicado.
- [ ] 4.2 Card principal: badge `status`, `output.text`, mensaje de error legible.
- [ ] 4.3 Panel colapsado «Detalles técnicos»: JSON completo + `traceId` copiable.
- [ ] 4.4 Vitest: render exitoso/error; no dump JSON crudo por defecto.

## Phase 5: Integrated quality and rollback
- [ ] 5.1 Flujo manual edit → run draft → publish → export versión.
- [ ] 5.2 Ejecutar lint, typecheck, tests, build; crear `verify-report.md`.
- [ ] 5.3 Verificar rollback UI: sin draft, playground exige versión persistida.
