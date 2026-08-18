# Ejemplo: menú multi-turno (capacidad horizontal)

Demuestra `manifest.session.enabled`: las `variables` (p. ej. `step`) sobreviven
entre mensajes con el mismo `sessionId`. Cada rama usa `text_response` para
contestar con texto fijo/plantilla **sin LLM**.

## Dominios donde aplica el mismo patrón

- FAQ / recepción con menú
- Onboarding o encuesta corta
- Cotización o triaje de soporte guiado

(WhatsApp u otros canales solo reutilizan el `sessionId`; no son el producto.)

## Probar

```bash
uv run bot-genesis-run serve examples/multi-turn-menu --port 8080
```

Tres turnos con el mismo `sessionId` en `POST /run`:

1. (sin `step`) → menú fijo + `step=active`
2. (`step=active`) → plantilla con `{{input}}` + `step=done`
3. (`step=done`) → despedida + `_endSession=true` y borra la sesión
