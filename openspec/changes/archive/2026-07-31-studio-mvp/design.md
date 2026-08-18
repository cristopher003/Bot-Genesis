# Design: Studio MVP

## Technical Approach

`studio-web` usará componentes cliente para sesión, React Flow y playground. El compilador determinista de `@bot-genesis/flow-schema` transformará `Canvas` a `FlowIr` con `node-definitions`; navegador y control plane compartirán la implementación. El servidor será la autoridad de la versión y persistencia inmutable.

## Architecture Decisions

| Decisión | Alternativas | Rationale |
|---|---|---|
| Compilador en `flow-schema` | Lógica en React Flow o NestJS | Es el contrato compartido Canvas/IR; evita divergencia con runtime. |
| Enviar Canvas + IR de previsualización, recompilar en servidor | Confiar en el IR cliente; enviar sólo Canvas | Conserva el contrato de la propuesta y detecta fallos UI; el servidor compara el IR normalizado (sin `version`) y persiste sólo su compilación autoritativa. |
| Parche automático con bloqueo de fila del bot y transacción | `MAX(version)+1` sin bloqueo; contador desnormalizado | `FOR UPDATE` serializa guardados por bot sin cambiar versiones previas ni requerir migrar datos. La restricción única sigue siendo defensa final. |
| JWT Bearer en memoria de sesión del cliente | `localStorage`; cookies nuevas | Reusa login y el guard global, limita exposición a XSS. |
| CORS explícito por entorno | `origin: true` | Sólo Studio configurado puede usar credenciales/token; no se abre el control plane en producción. |

## Data Flow

```mermaid
sequenceDiagram
  participant U as Usuario
  participant S as Studio
  participant C as Canvas compiler
  participant A as Control plane
  participant DB as PostgreSQL
  participant R as Runtime proxy
  U->>S: login / editar Canvas
  S->>A: POST /auth/login
  A-->>S: Bearer JWT
  S->>C: compile(canvas, versión prevista)
  S->>A: POST versiones {canvas, flowIr}
  A->>DB: BEGIN; bloquear bot; calcular parche
  A->>C: validate + compile(canvas, versión asignada)
  A->>DB: INSERT versión
  DB-->>A: BotVersion inmutable; COMMIT
  A-->>S: versión guardada
  S->>A: POST /versions/:version/run {input.text}
  A->>R: RunRequest existente
  R-->>S: RunResult
```

## Interfaces / Contracts

`compileCanvas(canvas, { flowId, version, registry })` devuelve `FlowIr`: conserva `id`/`type`, copia `data` a `config`, deriva puertos y convierte handles en referencias. Rechaza tipos, nodos, puertos y aristas inválidos.

`POST /bots/:botId/versions` pasa a aceptar `{ canvas, flowIr }`, sin `version`. El control plane bloquea el bot, obtiene la última versión creada, incrementa sólo `patch` (inicial `0.0.0`), compila con esa versión y verifica que el IR cliente normalizado coincide. En la misma transacción inserta `bot_versions`; ante fallo revierte bloqueo/asignación. `GET` y `POST /:version/run` se reutilizan. La respuesta continúa siendo `BotVersion`.

Studio adjunta `Authorization: Bearer <accessToken>`; `401` limpia sesión y redirige a `/login`. `NEXT_PUBLIC_CONTROL_PLANE_API_URL` debe ser alcanzable desde el navegador (`http://localhost:3001` en Compose). El API exige `CORS_ORIGIN` fuera de desarrollo y configura orígenes, métodos y cabeceras explícitos; Compose lo alinea con `http://localhost:3000`. Las llamadas API-runtime conservan su nombre de servicio.

## File Changes

| File | Action | Description |
|---|---|---|
| `packages/flow-schema/src/canvas-compiler.ts` | Create | Compilación determinista y errores tipados. |
| `packages/flow-schema/src/index.ts` | Modify | Exportar compilador. |
| `packages/flow-schema/test/canvas-compiler.test.ts` | Create | Nodos, puertos, errores y determinismo. |
| `apps/studio-web/app/login/page.tsx` | Create | Inicio de sesión. |
| `apps/studio-web/app/projects/page.tsx` | Create | Navegación de proyectos y bots. |
| `apps/studio-web/app/projects/[projectId]/bots/[botId]/page.tsx` | Create | Contenedor Studio/versiones/playground. |
| `apps/studio-web/app/lib/control-plane-client.ts` | Create | Cliente JWT y contratos HTTP. |
| `apps/studio-web/app/components/studio/*` | Create | Editor React Flow, paleta y playground. |
| `apps/studio-web/package.json` | Modify | React Flow y dependencias internas. |
| `apps/control-plane-api/src/bot-versions/{dto/create-bot-version.dto.ts,bot-versions.service.ts,bot-versions.repository.ts}` | Modify | DTO sin versión, recompilación y transacción bloqueada. |
| `apps/control-plane-api/src/main.ts` | Modify | CORS desde ConfigService. |
| `apps/control-plane-api/drizzle/*` | Create | Migración sólo si se requiere soporte de bloqueo/consulta. |
| `docker-compose.yml` | Modify | URLs públicas y orígenes CORS de desarrollo. |

## Testing Strategy

| Layer | What to Test | Approach |
|---|---|---|
| Unit | Compilador, cliente API, sesión y editor | Vitest; fixtures de seis nodos y errores de puertos. |
| API | JWT, validación/recompilación, aislamiento y respuestas | Jest/Supertest y Postgres de integración. |
| Concurrencia | Dos guardados simultáneos del mismo bot | Integración con `Promise.all`; dos parches consecutivos, sin 409/duplicado. |
| UI | Login, navegación, guardar y playground textual | Testing Library; E2E manual/Playwright si se incorpora. |

## Migration / Rollout

No hay migración destructiva. Se añade migración sólo si la consulta de bloqueo necesita índice de `bot_versions(bot_id, created_at)`; el rollback deshabilita Studio y conserva versiones ya inmutables.

## Risks and Open Questions

- `updated_at` de `bot_versions` tiene `$onUpdate`; aunque no existe ruta de edición, una actualización administrativa rompería la semántica de inmutabilidad y debe evitarse.
- El bloqueo calcula el siguiente parche desde la última versión creada; versiones históricas no canónicas deben normalizarse o rechazarse antes del MVP.
- `http_tool` puede habilitar SSRF en una ejecución futura; este cambio no amplía su política, pero el UI no debe eludir validación de provider contracts.
