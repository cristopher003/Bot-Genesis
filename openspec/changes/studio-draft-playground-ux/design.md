# Design: studio-draft-playground-ux

## Technical Approach

Cada bot tiene como máximo un borrador mutable (`bot_drafts`: `bot_id`, `canvas`, timestamps).
Studio carga `GET /bots/:botId/draft` al abrir el editor; si es null, inicializa desde la
versión seleccionada o canvas vacío. Autosave o «Guardar borrador» llama `PUT .../draft` con
validación canvas + configs proveedor. Playground usa `POST .../draft/run` cuando el canvas
difiere de la versión publicada seleccionada o cuando no hay versión persistida reciente.
«Publicar versión» llama `POST .../draft/publish` → `BotVersionsService.create`.

## Architecture Decisions

| Decisión | Elección | Razón |
|---|---|---|
| Persistencia draft | Fila CP separada | No contamina SemVer |
| FlowIR en run | Compilado efímero | No exportable |
| version en compile | `0.0.0` placeholder | Distinguible de publicado |
| Secretos | Mismo overlay que playground versión | Paridad de prueba |
| UX respuesta | Card + acordeón técnico | Legibilidad beta |

## Data Flow

```mermaid
sequenceDiagram
  participant S as Studio
  participant CP as Control Plane
  participant RT as runtime-api
  S->>CP: PUT /bots/:id/draft { canvas }
  CP->>CP: validate + compile check
  S->>CP: POST /bots/:id/draft/run { input }
  CP->>CP: compile FlowIR efímero + secretOverlay
  CP->>RT: POST /run
  RT-->>CP: RunResult
  CP-->>S: RunResult
  S->>S: render card output.text
  S->>CP: POST /bots/:id/draft/publish
  CP->>CP: BotVersionsService.create
  CP-->>S: BotVersion nueva
```

## Interfaces

Control Plane (org-scoped JWT):
- `GET /bots/:botId/draft` → `BotDraft | null`
- `PUT /bots/:botId/draft` → `{ canvas }` validado
- `POST /bots/:botId/draft/run` → mismo body que version run
- `POST /bots/:botId/draft/publish` → `BotVersion`

Studio state:
- `draftDirty`, `publishedVersion`, `lastRunResult`
- Playground: primary card (`status`, `output.text`, error message); collapsed `RunResult` JSON + `traceId`

## Modules and Files

| File | Acción |
|---|---|
| `apps/control-plane-api/src/bot-drafts/*` | Verificar/alinear con specs |
| `apps/studio-web/app/projects/.../page.tsx` | Carga draft, publish, playground |
| `apps/studio-web/app/components/studio/PlaygroundPanel.tsx` | UX respuesta (crear/modificar) |
| `apps/studio-web/app/lib/control-plane-client.ts` | draft API |
| `apps/studio-web/test/` | Vitest draft/playground |

## Rollout and Rollback

Feature flag `STUDIO_DRAFT_ENABLED` opcional en beta. Rollback: ocultar UI draft; deshabilitar
rutas CP o devolver 404; authors vuelven a guardar versión antes de probar.

## Testing Strategy

| Capa | Qué | Cómo |
|---|---|---|
| CP unit | upsert, run no crea version, publish crea | Jest |
| CP integration | cross-org 404 | integration suite |
| Studio | card UX, draft run | Vitest + RTL |
| E2E manual | edit → run → publish → export | checklist verify |
