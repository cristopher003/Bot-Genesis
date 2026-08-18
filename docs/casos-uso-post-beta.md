# Casos de uso — backlog post-beta (prioridades 1–5)

Guía práctica para **probar a mano** lo implementado en
`text-response-node`, `delay-merge-nodes`, `loops-subflows`,
`rich-channel-messages` y `document-attachments-input`.

Complementa el [manual de usuario](./manual-usuario.md). Suites automáticas:
ver `verify-report.md` de cada change en `openspec/changes/`.

---

## Preparación rápida

| Superficie | Cómo |
|------------|------|
| Studio playground | Draft con `schemaVersion` **2026-02**, secretos en Settings si usas LLM/HTTP |
| API exportada | `POST /run` con `input.text` (+ opcional `sessionId`, `attachments`) |
| Ejemplo multi-turno | `examples/multi-turn-menu/` + standalone `validate` / `run` |
| WhatsApp | Bundle con canal `whatsapp`, env `WHATSAPP_*`, webhook firmado |

---

## 1. Texto sin LLM (`text_response`)

**Objetivo:** Responder con plantilla fija sin gastar tokens.

**Flujo:** `chat_input` → `text_response` → `chat_output`

| # | Entrada | Config | Esperado |
|---|---------|--------|----------|
| 1.1 | `hola` | `template`: `Hola, soy el bot.` | `output.text` = ese string |
| 1.2 | `Ana` | `template`: `Hola {{input}}` | `Hola Ana` |
| 1.3 | cualquiera | `template`: `Paso: {{variables.step}}` y un `set_variable` previo `step=2` | `Paso: 2` |
| 1.4 | — | Plantilla con `{{variables.missing}}` sin valor | Error fail-closed (no inventa vacío) |

**Ejemplo real:** `examples/multi-turn-menu/` (saludos / siguiente / despedida).

---

## 2. Delay + fork + merge

**Objetivo:** Esperas y fan-out paralelo legal.

**Flujo A (delay):** `chat_input` → `delay` (`durationMs: 200`) → `text_response` → `chat_output`

| # | Acción | Esperado |
|---|--------|----------|
| 2.1 | Run en playground | Respuesta tras ~200 ms; status `success` |
| 2.2 | `durationMs: 0` | Compila y corre sin espera real |

**Flujo B (fork/merge):**

```
chat_input → fork(branches: a,b)
  a → set_variable(x=1) ─┐
  b → set_variable(y=2) ─┴→ merge(expectedInputs: a,b) → text_response → chat_output
```

| # | Acción | Esperado |
|---|--------|----------|
| 2.3 | Run válido | Ambos sets aplicados; el flujo continúa tras el merge |
| 2.4 | Dos edges saliendo de `chat_input` sin `fork` | Compile error (fan-out implícito prohibido) |
| 2.5 | `if_else` apuntando directo a `merge` | Compile error |
| 2.6 | Rama de `fork` que no llega a `merge` | Compile error |

---

## 3. Loop + subflow

**Objetivo:** While acotado y reutilización inline.

**Flujo loop:**

```
chat_input → loop(maxIterations: 3, condition true)
  body → set_variable(n = n+1) → (edge back to loop)
  done → text_response("n={{variables.n}}") → chat_output
```

| # | Acción | Esperado |
|---|--------|----------|
| 3.1 | Condition siempre true | Body 3 veces; sale por `done`; `_loopCounters` refleja el tope |
| 3.2 | Condition false | Sale inmediato por `done` |
| 3.3 | Ciclo A→B→A sin nodo `loop` | Compile error |
| 3.4 | Edge de vuelta solo hacia el `loop` | Compile OK |

**Flujo subflow:** padre con `subflow` cuyo IR interno hace `text_response("ok")`.

| # | Acción | Esperado |
|---|--------|----------|
| 3.5 | Nested 1 nivel | Padre recibe `current_text` = `ok` |
| 3.6 | Anidar más que `maxDepth` | Error en execute |

---

## 4. Mensajes ricos de canal (`channel_response`)

**Objetivo:** Botones/lista/media sin acoplar el lienzo a WhatsApp.

**Flujo:** `chat_input` → `channel_response` → `chat_output`

Ejemplo de config (botones):

```json
{
  "messages": [
    {
      "kind": "interactive",
      "interactiveType": "button",
      "body": "Elige una opción",
      "action": {
        "buttons": [
          { "id": "opt_a", "title": "Opción A" },
          { "id": "opt_b", "title": "Opción B" }
        ]
      }
    }
  ]
}
```

| # | Superficie | Acción | Esperado |
|---|------------|--------|----------|
| 4.1 | Playground / API | Run | `output.messages[0].kind=interactive` y `output.text` = body |
| 4.2 | WhatsApp | Usuario recibe botones | Graph API type `interactive` |
| 4.3 | WhatsApp | Usuario pulsa botón `opt_a` | Siguiente turno con `input.text=opt_a` |
| 4.4 | Flujo | `switch` sobre `input` / variable con casos `opt_a`/`opt_b` | Rama correcta |
| 4.5 | Media outbound | `kind: media`, `mediaType: document`, `url` pública | WA envía documento; API muestra caption/fallback |
| 4.6 | Sticker inbound | Usuario manda sticker | ACK 200, **sin** ejecutar el flujo |

---

## 5. Adjuntos de entrada (`attachments`)

**Objetivo:** Metadata de archivos en el estado; procesar con tu backend vía HTTP.

**API:**

```http
POST /run
Content-Type: application/json

{
  "input": {
    "text": "aquí va mi CV",
    "attachments": [
      {
        "id": "att-1",
        "mimeType": "application/pdf",
        "filename": "cv.pdf",
        "source": "upload"
      }
    ]
  }
}
```

| # | Acción | Esperado |
|---|--------|----------|
| 5.1 | Run con attachments | `variables._attachments[0].id == "att-1"` |
| 5.2 | `text_response` con `Archivo: {{variables._attachments.0.filename}}` o `http_tool` que lea `_attachments` | Metadata disponible para la lógica |
| 5.3 | WA: usuario envía PDF con caption | Texto = caption; attachment con `channelMediaId` |
| 5.4 | WA: imagen sin caption | Texto tipo `[image:<mediaId>]` + attachment |
| 5.5 | Operador usa `fetch_media(media_id)` (tests/mock o script) | Bytes del archivo; **no** quedan en session store |
| 5.6 | Fallo Graph al enviar | Usuario recibe mensaje genérico; worker no revienta |

**Patrón comercial típico:**  
`channel_response` (pide CV) → usuario manda PDF → `http_tool` a tu API de parseo → `text_response` / `channel_response` con resultado.  
El runtime **no** parsea PDFs.

---

## 6. Multi-turno (base ya en beta)

Usar junto con 1–5:

| # | Bundle | Pasos | Esperado |
|---|--------|-------|----------|
| 6.1 | `examples/multi-turn-menu` | `hola` → `continuar` → `adios` → otro mensaje | `step` avanza; `_endSession` limpia; 4º turno vuelve a menú |
| 6.2 | Studio | Mismo flujo con **sessionId** fijo en playground | Estado entre mensajes; “Nueva conversación” reinicia |
| 6.3 | Studio | Adjuntar PDF en playground (solo metadata) + Ejecutar | `runDraft` envía `attachments`; resultado con `_attachments` si el flujo las lee |
| 6.4 | Studio / API | Nodo `await_external` → `waiting`; resume con `_awaitExternal: false` + payload | Token/reason en resultado; siguiente turno continúa |

---

## Checklist de humo (15 min)

1. [ ] Studio: draft con `text_response` plantilla `{{input}}`
2. [ ] Studio: `channel_response` botones; playground muestra `messages` + texto
3. [ ] Compile: intento de fan-out sin `fork` → error
4. [ ] Loop de 3 iteraciones → contador en variables
5. [ ] `POST /run` con `attachments` → `_attachments` en resultado
6. [ ] Studio playground: adjunto metadata → misma forma en variables
7. [ ] `await_external` → `status: waiting`; resume con variables JSON
8. [ ] (Opcional WA) Botón inbound → switch por id; PDF inbound → metadata

---

## Referencias OpenSpec

| # | Change | Verify |
|---|--------|--------|
| 1 | [`text-response-node`](../openspec/changes/text-response-node/) | PASS |
| 2 | [`delay-merge-nodes`](../openspec/changes/delay-merge-nodes/) | PASS |
| 3 | [`loops-subflows`](../openspec/changes/loops-subflows/) | PASS |
| 4 | [`rich-channel-messages`](../openspec/changes/rich-channel-messages/) | PASS |
| 5 | [`document-attachments-input`](../openspec/changes/document-attachments-input/) | PASS |
| 6 | [`commercial-sessions`](../openspec/changes/commercial-sessions/) | PASS |
| 7 | [`http-tools-robust`](../openspec/changes/http-tools-robust/) | PASS |
| 8 | [`playground-attachments`](../openspec/changes/playground-attachments/) | PASS |
| 9 | [`await-external`](../openspec/changes/await-external/) | PASS |
| 10 | [`export-observability`](../openspec/changes/export-observability/) | PASS |
| 11 | [`node-plugins`](../openspec/changes/node-plugins/) | PASS |
