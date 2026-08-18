# Manual de usuario — Bot Genesis (beta)

Guía práctica para diseñar, probar, publicar y desplegar bots con el estado
actual de la plataforma (beta determinista multicanal).

## 1. Qué es Bot Genesis

Bot Genesis es una **herramienta general** (visual, **export-first**) para crear
desde bots simples de un turno hasta flujos comerciales multi-paso con
integraciones. Diseñas en Studio, pruebas un borrador, publicas una versión
inmutable y la exportas para correr sola (API, webchat, WhatsApp u otros canales
futuros), sin amarrarte al Studio ni al Control Plane en producción.

No está limitada a WhatsApp ni a un vertical (p. ej. reclutamiento): esos son
casos de uso posibles. Principios: [visión de producto](./product-vision.md).

### Canales disponibles en beta

| Canal | Dónde | Notas |
|-------|--------|------|
| Playground (Studio) | Plataforma | Prueba el borrador con secretos de org |
| API `POST /run` | App exportada / runtime | Contrato JSON versionado |
| Webchat | App exportada (`/`) | UI mínima sobre la misma API |
| WhatsApp Cloud API | App exportada | Webhook firmado + idempotencia |

### Nodos que puedes usar hoy

| Nodo | Uso |
|------|-----|
| `chat_input` | Entrada de texto del canal |
| `llm` | Modelo OpenAI-compatible (OpenAI, Azure, Ollama, OpenRouter, Groq, custom) |
| `http_tool` | Llamada HTTP con plantillas, auth por env y mapeo de respuesta |
| `text_response` | Texto fijo o plantilla (`{{input}}`, `{{text}}`, `{{variables.x}}`) sin LLM |
| `channel_response` | Salida rica: texto / botones|lista / media → `output.messages` (+ texto fallback) |
| `delay` | Espera en la ruta actual (`durationMs`) |
| `fork` | Fan-out paralelo a ramas nombradas (cada una debe llegar a un `merge`) |
| `merge` | Barrera `mode: all` — continúa cuando llegan todas las entradas |
| `loop` | While acotado (`condition` + `maxIterations`); conecta `body` de vuelta al loop |
| `subflow` | Ejecuta un FlowIR anidado inline (máx. 20 nodos, `maxDepth`) |
| `set_variable` | Guardar valores JSON en el estado de la ejecución |
| `if_else` | Bifurcación por condición estructurada |
| `switch` | Bifurcación por casos + default |
| `await_external` | Pausa HITL (`status: waiting`) hasta resume |
| `rag_retrieve` | Recupera chunks de una KB del proyecto → `variables._ragContext` |
| `chat_output` | Respuesta final al usuario (pasa `current_text` / messages al canal) |

**Adjuntos de entrada:** `RunRequest.input.attachments[]` se copia a
`variables._attachments` (metadata). En WhatsApp, documento/imagen/audio/video
entrante rellenan esa lista; el caption (si hay) va como texto. Descarga de
bytes: helper `fetch_media` en standalone (no se persisten blobs en sesión).

También existen nodos `stt` / `tts` en el catálogo, pero **voz/telefonía no es
canal beta**; úsalos solo si tienes proveedores y un canal de audio propio.

### Lo que aún no está

- Agentes ReAct, memoria semántica de largo plazo
- Streaming de tokens, Messenger / Instagram
- OCR/parseo de PDF en el runtime (usar `http_tool` → tu backend)
- Observabilidad enterprise (Épica 7)
- Extensiones Épica 8 (cosign, multi-env CP) — slice 1: ver [release-and-promotion](./runbooks/release-and-promotion.md)
- Nodo SQL/`db_query` (aplazado; hoy: `http_tool`)
- Snapshot RAG en export standalone (MVP hosted: KB en proyecto + nodo `rag_retrieve`)

---

## 2. Arrancar el entorno local

### Requisitos

- Docker + Compose v2
- (Opcional) Node 20+, pnpm 9, Python 3.11+, uv — para CLI y smoke sin Docker

### Levantar la plataforma

Desde la raíz del repositorio:

```bash
docker compose up --build
```

URLs:

| Servicio | URL |
|----------|-----|
| Studio | http://localhost:3000 |
| Control Plane API | http://localhost:3001 |
| Runtime API | http://localhost:8000 |
| PostgreSQL (host) | `localhost:5433` → contenedor `:5432` |

> Si el build falla descargando pnpm (`CONNECT_TIMEOUT` a npm), el compose ya
> usa `network: host` solo en el **build**. Si persiste, revisa DNS/red de Docker.

> En el host, el puerto `5432` suele estar ocupado por PostgreSQL del sistema;
> por eso Compose publica Postgres en **5433**.

Las migraciones de base de datos se aplican al arrancar el Control Plane
(`bot_drafts`, secretos, etc.). Si ves `relation "bot_drafts" does not exist`,
ejecuta:

```bash
docker compose exec control-plane-api \
  node apps/control-plane-api/dist/database/migrate.js
```

### Smoke del bot standalone (sin Studio)

```bash
./scripts/beta-smoke.sh
# o
uv run bot-genesis-run serve examples/exported-bot --port 8080
```

Abre http://localhost:8080/ (webchat demo echo).

---

## 3. Primeros pasos en Studio

### 3.1 Registro e inicio de sesión

1. Abre http://localhost:3000
2. Regístrate (crea organización + usuario) o inicia sesión
3. Guarda el token: la sesión JWT dura 1h en el entorno de desarrollo

### 3.2 Proyecto y bot

1. Crea un **proyecto** dentro de tu organización
2. Crea un **bot** dentro del proyecto
3. Entra al editor: verás paleta, lienzo, propiedades y playground

### 3.3 Secretos de organización

1. Ve a **Settings → Secrets**
2. Añade nombres como `OPENAI_API_KEY`, `CRM_API_TOKEN`, etc.
3. En los nodos solo referencias el **nombre** de la variable, nunca el valor
4. El playground inyecta esos secretos solo en pruebas; el export **no** lleva secretos

---

## 4. Diseñar un flujo

Patrón mínimo:

```
chat_input → … lógica / HTTP / LLM … → chat_output
```

### Consejos

1. Empieza siempre con `chat_input` y termina con `chat_output`
2. Para menús/FAQ sin LLM: `text_response` (plantilla) → `chat_output`
3. Para botones/listas/media en WhatsApp: `channel_response` → `chat_output`
   (en API/webchat verás el texto fallback; en WA se envía el mensaje rico)
4. Configura el LLM con `apiKeyEnvVar` (ej. `OPENAI_API_KEY`) y un preset
5. Usa `set_variable` para guardar intención, idioma o datos de HTTP
6. Usa `if_else` / `switch` para rutas explícitas (saludos, menú, errores)
7. En `http_tool`: URL/plantillas, timeout, auth por env, `responseMappings`
8. El borrador se **auto-guarda**; usa **Publicar nueva versión** cuando esté listo

Casos de prueba post-beta (prioridades 1–5):
[docs/casos-uso-post-beta.md](./casos-uso-post-beta.md).

Paridad comercial (flujo tipo Talent exportable):
[criterios-paridad-comercial.md](./criterios-paridad-comercial.md) y el ejemplo
[`examples/commercial-recruitment-lite/`](../examples/commercial-recruitment-lite/).

### Playground

1. Escribe un mensaje de prueba
2. Ejecuta el **borrador** (no crea versión)
3. Revisa texto, estado, ruta tomada y errores legibles
4. El JSON técnico / `traceId` queda como detalle

### Publicar

- **Publicar** crea una `BotVersion` inmutable (SemVer)
- Las versiones publicadas se pueden exportar; el borrador no es el artefacto de deploy

---

## 5. Exportar y desplegar un bot

### Opción A — Deploy pack (recomendado)

1. Publica una versión
2. Exporta el **deploy pack** (ZIP) desde Control Plane / Studio
3. En la máquina destino:

```bash
unzip bot-deploy.zip && cd carpeta-del-pack
cp .env.example .env   # rellenar secretos reales
docker compose up
```

Detalle operativo: [runbooks/standalone-deploy.md](./runbooks/standalone-deploy.md).

### Opción B — CLI sobre un bundle

```bash
uv run bot-genesis-run validate ./bundle
uv run bot-genesis-run run ./bundle --input ./input.json
uv run bot-genesis-run serve ./bundle --port 8080
```

### Endpoints del standalone

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/health` | Salud + botId/versión/canales |
| GET | `/ready` | Readiness (bundle cargado; healthcheck Compose) |
| GET | `/` | Webchat |
| POST | `/run` | Ejecutar flujo |
| GET/POST | `/webhooks/whatsapp` | WhatsApp (si está habilitado) |

### Observabilidad del export (opcional)

En `.env` del deploy pack:

```bash
# OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
# OTEL_SERVICE_NAME=standalone-runtime
```

El runtime emite spans/métricas OTLP y logs JSON de `/run` con `traceId` y
`sessionId`. Sin collector propio, el bot sigue sirviendo; la Épica 7
avanzada (dashboards/SLO) sigue fuera de alcance.

### WhatsApp (app exportada)

En `.env` del deploy pack:

```bash
WHATSAPP_ENABLED=true
WHATSAPP_VERIFY_TOKEN=...
WHATSAPP_APP_SECRET=...
WHATSAPP_ACCESS_TOKEN=...
WHATSAPP_PHONE_NUMBER_ID=...
```

Configura en Meta el webhook hacia `https://tu-host/webhooks/whatsapp`.
El adaptador valida firma HMAC, deduplica mensajes y responde texto.

---

## 6. Ideas de bots viables con el estado actual

Estas ideas usan solo nodos y canales de la beta (sin memoria larga ni agentes).

### 1. FAQ / recepción con menú

- `switch` o `if_else` por palabras clave (horarios, precios, ubicación)
- Respuestas fijas o LLM corto por rama
- Canales: webchat + WhatsApp

### 2. Clasificador de intención + respuesta

- LLM con system prompt que devuelve una etiqueta (`ventas` / `soporte` / `otro`)
- `set_variable` + `switch` a plantillas distintas
- Ideal para triaje antes de un humano (usa el nodo **Await External** para
  `status: waiting` y resume por API o panel **Agente (HITL)** del playground en Studio)

### 3. Consulta a API interna / CRM

- `http_tool` con bearer/`api-key-header` desde env
- Plantillas con el texto del usuario o variables
- `responseMappings` → texto amable en `chat_output` (con o sin LLM)

### 4. Cotizador o calculadora simple

- Extraer datos con LLM o patrones
- `set_variable` para montos
- `if_else` por rangos / reglas de negocio
- Respuesta formateada (sin loops: un turno o flujo lineal)

### 5. Bot de estado de pedido

- Usuario envía número de orden
- `http_tool` a tu backend
- Ramas: encontrado / no encontrado / error de API

### 6. Asistente de onboarding interno

- Menú `switch`: VPN, accesos, políticas
- Enlaces y pasos estáticos; LLM solo para reformular

### 7. Echo / smoke de despliegue

- Solo `chat_input` → `chat_output` (como `examples/exported-bot`)
- Sirve para validar Compose, health y webchat antes de meter LLM

### 8. WhatsApp “primera línea”

- Mismo flujo FAQ o pedidos, desplegado standalone con webhook Meta
- Texto únicamente (sin media/voz en beta)

### Patrones recomendados

| Patrón | Nodos |
|--------|-------|
| Lineal con IA | input → llm → output |
| Menú determinista | input → switch → (textos / llm) → output |
| API + narrativa | input → http_tool → set_variable → llm → output |
| Guardas | input → if_else (vacío/abuso) → rechazo \| flujo normal |

### Qué evitar por ahora

- Conversaciones largas que dependan de memoria entre sesiones
- Agentes que “decidan herramientas” en bucle (ReAct)
- Subflows por referencia a otro bot del Control Plane (hoy solo inline)
- Multimedia (audio, imagen) como canal principal

---

## 7. Checklist de calidad antes de publicar

- [ ] Flujo compila sin errores en el editor
- [ ] Playground cubre las ramas `if_else` / `switch` importantes
- [ ] Secretos solo por nombre; existen en Settings o en `.env` del deploy
- [ ] `http_tool` tiene timeout y no apunta a redes internas prohibidas
- [ ] Publicaste una versión y probaste export / `bot-genesis-run validate`
- [ ] Si usas WhatsApp: verify token, firma y un mensaje de prueba real

---

## 8. Problemas frecuentes

| Síntoma | Causa probable | Qué hacer |
|---------|----------------|-----------|
| Registro 500 `EAI_AGAIN postgres` | Postgres fuera de la red / puerto 5432 ocupado | Usar `5433:5432`, `docker compose up -d --force-recreate postgres` |
| `relation "bot_drafts" does not exist` | Migraciones no aplicadas | `migrate.js` (o recrear control-plane con el `command` del compose) |
| Build Docker no baja pnpm | Red bridge sin acceso a npm | `build.network: host` (ya en compose) |
| LLM falla en playground | Falta secreto de org | Settings → Secrets |
| Export sin WhatsApp | Canal solo en standalone con env | Activar `WHATSAPP_*` en el deploy pack |

---

## 9. Sesiones multi-turno

Capacidad **horizontal**: con el mismo `sessionId`, las `variables` del flujo
persisten entre turnos (menús, encuestas, onboarding, cotización, soporte…).

En `manifest.session`:

| Campo | Rol |
|-------|-----|
| `enabled` | Activa persistencia en standalone |
| `ttlSeconds` | TTL absoluto (sliding: se renueva en cada save) |
| `idleTimeoutSeconds` | Si pasa este tiempo sin save, la sesión se considera vencida al cargar |
| `maxVariablesBytes` | Tope del JSON de variables (default 64 KiB); si se pasa, el save falla |

- **Studio playground:** reutiliza la sesión automáticamente; usa **Nueva conversación** para resetear.
- **Adjuntos en playground:** el selector de archivos envía solo metadata
  (`id`, `mimeType`, `filename`, `sizeBytes`) como `input.attachments` → el runtime
  rellena `variables._attachments`. **No se suben bytes**; sirve para probar el
  flujo (p. ej. `text_response` con `{{variables._attachments.0.filename}}`) sin WhatsApp.
- **Export / standalone:** declara `manifest.session.enabled` (ver
  [`examples/multi-turn-menu/`](../examples/multi-turn-menu/) y
  [`examples/commercial-recruitment-lite/`](../examples/commercial-recruitment-lite/)).
- **Patrón de autoría:** `switch` / `if_else` sobre `variables.step` + `set_variable`;
  cierra con `_endSession: true`.
- Estado: `SESSION_STATE_DIR` (standalone SQLite) o Postgres `DATABASE_URL` (runtime hosted).

### HTTP tool (reintentos y errores)

En el nodo `http_tool` puedes configurar:

- `retry.maxRetries` — reintentos ante 429/5xx (backoff)
- `errorPolicy.onNonSuccess: continue` — no tumba el flujo; escribe `_httpStatus`, `_httpOk`, `_httpError` para ramificar con `switch` / `if_else`

### Knowledge bases (RAG)

En la página del **proyecto** puedes crear una KB e indexar texto (requiere
secret `OPENAI_API_KEY` en la org). Copia el ID de la KB al nodo
**RAG Retrieve** (`knowledgeBaseId`). Flujo típico:

`chat_input` → `rag_retrieve` → `llm` (system prompt con
`{{variables._ragContext}}`) → `chat_output`.

Hosted (Studio playground / runtime-api con `DATABASE_URL` + pgvector).
Standalone sin snapshot de KB falla con mensaje claro (export RAG = slice 2).

### Await externo / handoff

Nodo **Await External** (`await_external`):

1. Escribe `_awaitExternal: true`, `_awaitToken`, `_awaitReason` (y opcionalmente un mensaje al usuario).
2. El turno termina; `/run` responde `status: "waiting"` + `awaitExternal: { token, reason, nodeId? }`.
3. **Resume:** mismo `sessionId` con variables JSON, p. ej.
   `{ "_awaitExternal": false, "externalResult": "aprobado" }` y un `input.text` de ack.
4. En Studio playground, si el resultado es `waiting`, usa el panel **Agente (HITL)** →
   edita variables JSON y **Reanudar espera** (mismo `sessionId`).
5. **Cola multi-sesión:** panel **Cola HITL** lista esperas del draft
   (`GET /bots/:id/draft/waiting-sessions`, scope `{botId}:0.0.0`). Selecciona
   una sesión y Resume como arriba. En standalone: `GET /sessions/waiting`.
6. El flujo usa `switch` / `if_else` sobre esos flags/`step` para continuar.

No bloquea el HTTP del canal; no hay checkpoints mid-grafo.

### Plugins de nodo (standalone)

Cuando `http_tool` no alcanza (lógica in-process), monta **plugins firmados**
fuera del core — nunca verticales dentro de `packages/`. Preferido: **Ed25519**
(pubkey en runtime); HMAC legacy sigue válido.

```bash
export BOT_GENESIS_PLUGIN_DIRS=/ruta/a/examples/plugins/demo-echo
export BOT_GENESIS_PLUGIN_PUBLIC_KEY=81dfefc6606d8341964cb7bfe916c4737d6c215bf8a658c43f9c7a5a3bf6d2e0
# legacy HMAC: BOT_GENESIS_PLUGIN_SIGNING_KEY=tu-clave-hmac
# desarrollo local sin firma:
# export BOT_GENESIS_PLUGIN_ALLOW_UNSIGNED=1
```

Cada plugin es un directorio con `plugin.json`, módulo Python y `signature.sig`
(`ed25519:<hex>` o hex HMAC). Ejemplo: [`examples/plugins/demo-echo/`](../examples/plugins/demo-echo/).
Keygen/firma: `uv run python -m flow_executor.plugin_cli keygen|sign`.

En Studio, configura las mismas variables en el **Control Plane**; la paleta
carga el catálogo (`GET /plugins/catalog`) y puedes añadir nodos plugin al
canvas, guardar y publicar. El playground hosted **no ejecuta** plugins:
exporta y corre con standalone + `BOT_GENESIS_PLUGIN_DIRS`.

## 10. Dónde leer más

- [Visión de producto](./product-vision.md) — herramienta general, no un solo vertical
- [Roadmap beta](./roadmap-beta-estable.md) — alcance y post-beta
- [Deploy standalone](./runbooks/standalone-deploy.md) — Compose del bot exportado
- [Verificación beta](./beta-verify-report.md) — matriz de pruebas
- [Arquitectura](./architecture/overview.md) — visión técnica del monorepo
