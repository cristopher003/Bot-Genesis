# Ejemplo: commercial-recruitment-lite

Bot exportable que demuestra la **paridad de experiencia** con un flujo tipo
TALENT_WSS (menú → consentimiento → datos → vacantes → CV → confirmación),
usando solo primitivas horizontales de Bot Genesis.

Criterios: [`docs/criterios-paridad-comercial.md`](../../docs/criterios-paridad-comercial.md).

## Qué incluye

| Paso Talent | Implementación Genesis |
|-------------|------------------------|
| START / MENU | `channel_response` botones + `step=menu` |
| CONSENT | botones `consent_yes` / `consent_no` |
| COMPANY / PROVINCE / AREA | captura texto → `variables.*` |
| VACANCY_LIST / DETAIL | botones demo (`vac_1`…); en prod → `http_tool` a tu API |
| CV_UPLOAD | texto o caption/archivo → `cvRef` (+ `_attachments` en WA) |
| CONFIRMATION | resumen + confirmar/cancelar + `_endSession` |

**No incluye** (a propósito): OCR de CV, Redis/Rabbit, cliente Talent Room
embebido. Eso se conecta con `http_tool` a tu backend.

## Regenerar canvas / flow.ir

```bash
node scripts/build-commercial-recruitment-lite.mjs
```

## Probar

```bash
# Validar bundle
uv run bot-genesis-run validate examples/commercial-recruitment-lite

# Servir (API + webchat; WhatsApp si configuras WHATSAPP_*)
uv run bot-genesis-run serve examples/commercial-recruitment-lite --port 8080
```

Happy path con el mismo `sessionId` en `POST /run`:

1. `hola` → menú  
2. `opt_jobs` → consentimiento  
3. `consent_yes` → pide empresa  
4. `Acme` → provincia  
5. `Madrid` → área  
6. `IT` → vacantes  
7. `vac_2` → detalle  
8. `apply_yes` → pide CV  
9. `cv.pdf` (o adjunto WA) → nombre  
10. `Ana Pérez` → confirmación  
11. `confirm_yes` → cierre  

Script de humo:

```bash
uv run pytest apps/standalone-runtime/tests/test_commercial_recruitment_lite.py -q
```

## Conectar Talent Room de verdad

1. Sustituye el listado estático de vacantes por un nodo `http_tool` GET a tu API.  
2. En la confirmación, añade `http_tool` POST con `variables` + metadata de
   `_attachments`.  
3. El parseo de CV sigue en ese backend, no en Genesis.
