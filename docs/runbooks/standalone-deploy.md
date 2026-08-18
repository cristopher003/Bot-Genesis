# Runbook: desplegar un bot standalone

Despliegue de un artefacto exportado **sin Control Plane ni Studio** (ADR-0002).

## 1. Obtener el deploy pack

Desde Studio / Control Plane: exportar como **deploy pack** (ZIP), o generar localmente con `@bot-genesis/export-import` (`buildDeployPackFiles` / `writeDeployPackDirectory`).

Contenido esperado:

- `bundle/` — `canvas.json`, `flow.ir.json`, `manifest.json`, `variables.schema.json`
- `docker-compose.yml`
- `.env.example` (solo nombres de secretos, ADR-0009)
- `README.md`
- `input.example.json`

## 2. Configurar entorno

```bash
cp .env.example .env
# Completar valores reales (OPENAI_API_KEY, etc.)
# WhatsApp opcional:
# WHATSAPP_ENABLED=true
# WHATSAPP_VERIFY_TOKEN=...
# WHATSAPP_APP_SECRET=...
# WHATSAPP_ACCESS_TOKEN=...
# WHATSAPP_PHONE_NUMBER_ID=...
# Observabilidad opcional:
# OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318
# OTEL_SERVICE_NAME=standalone-runtime
```

## 3. Arrancar

### Opción A — imagen publicada (release train)

Tras un release (`vX.Y.Z`), el deploy pack puede tirar de GHCR:

```bash
# IMAGE ya viene en docker-compose.yml como
# ghcr.io/bot-genesis/standalone-runtime:0.1.0 (o la minVersion del manifest)
docker compose pull
docker compose up
```

Ver [release-and-promotion.md](./release-and-promotion.md).

### Opción B — build local (fallback)

Si la imagen pública no está disponible, construye desde el monorepo:

```bash
# desde la raíz del monorepo
docker build -f apps/standalone-runtime/Dockerfile -t ghcr.io/bot-genesis/standalone-runtime:0.1.0 .
```

Luego, dentro del deploy pack:

```bash
docker compose up
```

## 4. Verificar

| Canal | Cómo |
|-------|------|
| Ready | `curl http://localhost:8080/ready` → `status: ready` |
| Health | `curl http://localhost:8080/health` → `status: ok` + botId/versión |
| API | `POST /run` con `flowId`/`version` del manifest + `input.text` |
| Webchat | abrir `http://localhost:8080/` |
| WhatsApp | Meta webhook → `GET/POST /webhooks/whatsapp` (firma HMAC + idempotencia) |

## 4.1 Observabilidad (opcional)

```bash
# En .env del deploy pack
OTEL_EXPORTER_OTLP_ENDPOINT=http://tu-collector:4318
OTEL_SERVICE_NAME=standalone-runtime
```

- Spans/métricas OTLP/HTTP hacia tu collector (ADR-0008).
- Logs JSON de `POST /run` incluyen `traceId`, `sessionId`, `status`, `duration_ms`.
- Compose usa `GET /ready` como healthcheck.

## 5. Smoke local sin Docker

Desde el monorepo:

```bash
./scripts/beta-smoke.sh
# o: uv run bot-genesis-run serve examples/exported-bot --port 8080
```

## 6. Rollback

- Desactivar WhatsApp: `WHATSAPP_ENABLED=false` (o quitar las vars).
- Volver a la imagen/tag anterior en `docker-compose.yml`.
- Re-exportar una versión publicada conocida; las `BotVersion` siguen siendo inmutables.
