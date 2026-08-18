# Proposal: studio-mvp

## Intent

Entregar el vertical slice web para que un usuario autenticado navegue proyectos y bots, modele un flujo visual, guarde una versión inmutable y lo pruebe con texto.

## Scope

### In Scope
- Login sobre la autenticación JWT existente y navegación Proyecto → Bot → versión.
- Studio React Flow con los seis nodos base: `chat_input`, `llm`, `http_tool`, `stt`, `tts`, `chat_output`.
- Compilador compartido Canvas → FlowIR; validar ambos artefactos antes de guardar.
- Guardado crea una nueva `BotVersion` con parche semver auto-incrementado, sin mutar versiones previas.
- Playground textual que ejecuta la versión guardada mediante el proxy de ejecución existente.

### Out of Scope
- Entrada/salida de voz, exportación, importación y borradores.
- Edición de versiones ya persistidas, streaming y nuevas rutas de ejecución.

## Capabilities

### New Capabilities
- `studio-web`: login, navegación de proyectos/bots, editor React Flow y playground de texto.
- `canvas-flow-compiler`: transformación determinista del Canvas visual al FlowIR ejecutable compartida por Studio y validación.
- `studio-version-save`: creación desde Studio de versiones inmutables con incremento automático de parche.

### Modified Capabilities
- `control-plane-crud`: la creación de versiones debe soportar la asignación segura del siguiente parche y conservar validación/aislamiento existentes.

## Approach

Implementar el compilador como paquete TypeScript compartido, con mapeo explícito de nodos, puertos, conexiones y configuración. Studio mantiene el Canvas como estado editable; al guardar compila, valida y envía Canvas+FlowIR al control plane. El servidor calcula el siguiente parche por bot bajo una restricción/operación atómica; el cliente nunca actualiza una versión. El playground solo acepta texto y ejecuta la versión recién guardada o seleccionada.

## Affected Areas

| Area | Impact | Description |
|---|---|---|
| `apps/studio-web` | Modified | Rutas, sesión, navegación, React Flow y playground |
| `packages/flow-schema` | Modified | Compilador Canvas → FlowIR y pruebas |
| `packages/node-definitions` | Modified | Metadatos/registro reutilizable de los seis nodos |
| `apps/control-plane-api/src/bot-versions` | Modified | Reserva atómica de parche y creación |
| `packages/shared-types` | Modified | Contratos consumidos por Studio, si son necesarios |

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Canvas y FlowIR divergen | Med | Un único compilador, validación previa y pruebas por nodo/enlace |
| Colisión al guardar simultáneamente | Med | Incremento resuelto transaccionalmente en el servidor |
| Dependencia de API entre UI y control plane | Low | Reusar JWT, CRUD y proxy `/run` ya especificados |

## Rollback Plan

Revertir los cambios de Studio y compilador. Las versiones ya creadas permanecen válidas e inmutables; no hay migración destructiva. Deshabilitar la creación desde Studio deja intactas las APIs y el runtime.

## Dependencies

- `basic-auth`, `domain-model`, `control-plane-crud`, `flow-execution` y `run-endpoint`.
- React Flow y los validadores existentes de `@bot-genesis/flow-schema`.

## Success Criteria

- [ ] Un usuario inicia sesión, navega sus proyectos/bots y abre el Studio.
- [ ] Los seis nodos se conectan y compilan a un FlowIR válido.
- [ ] Cada guardado crea el siguiente parche, conserva Canvas+FlowIR y no modifica la versión anterior.
- [ ] El playground textual devuelve el resultado de la versión guardada.
