# Proposal: await-external

## Product framing

Bot Genesis es una herramienta **general**. Soporte, ops, reclutamiento y
pedidos necesitan pausar el bot hasta que un sistema externo (CRM, agente
humano, worker) reanude la conversación — sin bloquear el HTTP del canal.

## Intent

Formalizar **await externo / handoff** como primitiva horizontal:

1. Nodo `await_external` marca la sesión (`_awaitExternal`, token, reason).
2. El turno **termina** (como multi-turno); el wire reporta `status: "waiting"`.
3. Resume = mismo `POST /run` con `sessionId` + `variables` (JSON) que limpian
   el await e inyectan el resultado externo.

## Scope

### In Scope

- Nodo `await_external` (`reason` + `message` opcional plantillado).
- `RunResult.status` += `waiting` + campo `awaitExternal`.
- `RunRequest.variables` admite JSON (no solo strings) para resume tipado.
- Persistencia de sesión en waiting (igual que success).
- WhatsApp / webchat tratan `waiting` como respuesta entregable.
- Studio: paleta + form; playground muestra status `waiting`.
- Tests schema/executor/runtime/standalone + docs.

### Out of Scope

- Checkpoints LangGraph / interrupt mid-graph.
- API `/resume` separada (alias innecesario).
- Consola de agentes humanos en Studio.
- Colas Redis / workers del dominio del cliente.
- Nudges de inactividad.

## Approach

Ver `design.md`.

## Success Criteria

- [ ] Tras `await_external`, `/run` responde `waiting` + token/reason.
- [ ] Resume con `sessionId` + `_awaitExternal: false` + payload continúa el flujo.
- [ ] Canal WhatsApp envía el mensaje de handoff (no trata waiting como error).
- [ ] Suites verdes.
