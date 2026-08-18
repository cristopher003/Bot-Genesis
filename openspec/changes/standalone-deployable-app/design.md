# Design: standalone-deployable-app

## Technical Approach

El operador despliega una imagen o proceso Python con `BUNDLE_DIR` apuntando al directorio de
cuatro JSON. En `lifespan`, `load_bundle()` valida schemas, equivalencia canvas/flow, env y
canales; fallo aborta el arranque. El servicio expone webchat HTML mínimo que POSTea a
`/run` con `flowId`/`version` del bundle cargado. No hay base de datos ni llamadas al Control
Plane.

## Architecture Decisions

| Decisión | Elección | Razón |
|---|---|---|
| Bundle | Uno por instancia | Simplicidad beta |
| Secretos | Process env / `.env` | ADR-0009; sin vault |
| flowIr en /run | Rechazado 400 | Evita ejecución arbitraria |
| Canales servidos | `api`, `webchat` | Alcance beta |
| Motor | `flow_executor.execute` compartido | ADR-0002 |

## Data Flow

```mermaid
sequenceDiagram
  participant U as Usuario webchat
  participant S as standalone FastAPI
  participant L as load_bundle
  participant X as flow_executor
  S->>L: startup(BUNDLE_DIR)
  L-->>S: LoadedBundle o fail
  U->>S: POST /run { input.text }
  S->>S: assert flowId/version match
  S->>X: execute(bundle.flow_ir)
  X-->>S: RunResult
  S-->>U: output.text / error
```

## Interfaces

Environment:
- `BUNDLE_DIR` (required): path al directorio del bundle.
- Variables listadas en `manifest.requiredEnv`: valores del operador.

HTTP:
- `GET /` → webchat HTML (no schema OpenAPI).
- `GET /health` → `{ status, botId, name, version, runtimeVersion, channels }`.
- `POST /run` → mismo `RunRequest`/`RunResult` que runtime-api, sin `flowIr`/`secretOverlay`.

Manifest channels: `["api", "webchat"]` para bundles beta; otros valores MUST fallar en load
hasta que exista el adaptador correspondiente.

## Modules and Files

| File | Acción |
|---|---|
| `apps/standalone-runtime/src/standalone_runtime/server.py` | App FastAPI + rutas |
| `apps/standalone-runtime/src/standalone_runtime/static/webchat.html` | UI mínima |
| `apps/standalone-runtime/src/standalone_runtime/loader.py` | Validación canales/env |
| `apps/standalone-runtime/src/standalone_runtime/execution.py` | Wrapper execute |
| `apps/standalone-runtime/Dockerfile` | Imagen desplegable |
| `docker-compose.bundle.yml` | Smoke compose |
| `examples/exported-bot/` | Fixture |

## Rollout and Rollback

Documentar tag de imagen y versión mínima de runtime en manifest. Rollback: redeploy imagen
anterior + bundle compatible con `runtime.minVersion`.

## Testing Strategy

| Capa | Qué | Cómo |
|---|---|---|
| Unit | loader diagnostics | pytest |
| API | /health, /run rejects | TestClient |
| Paridad | mismo IR hosted vs standalone | fixture compartido |
| Smoke | compose build + curl | script CI/manual |
| Webchat | POST desde página | playwright opcional post-beta |
