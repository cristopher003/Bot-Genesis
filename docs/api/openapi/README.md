# OpenAPI specs — reserved for Épica 2+

This directory is a structural placeholder, created by `scaffold-monorepo`
(Épica 1 — fundación del repositorio) for tree completeness. It does not yet
contain any OpenAPI documents.

## What will live here

Once `apps/control-plane-api` (NestJS, Épica 2 — dominio y persistencia)
grows real CRUD endpoints for `Organization`/`Project`/`Bot`/`BotVersion`,
and once `apps/runtime-api` (FastAPI, Épica 5 — runtime MVP) exposes its
`/run` endpoint for real, this directory will hold the corresponding
OpenAPI 3.x documents:

- `v1/control-plane-api.openapi.json` (or `.yaml`) — likely generated
  directly from NestJS's `@nestjs/swagger` decorators rather than
  hand-written, since Nest can emit this from the real controllers.
- `v1/runtime-api.openapi.json` — FastAPI generates this natively from its
  route/Pydantic-model definitions (`app.openapi()`); this would be that
  generated document, checked in for external consumers (SDK generation,
  Postman collections, contract testing) rather than only served live at
  `/openapi.json`.

The `v1/` subdirectory already exists (empty) to establish the versioning
convention up front — a future `v2/` sibling is how a breaking API version
would be documented, independent of `schemaVersion` (which versions the
`canvas.json`/`flow.ir.json`/`manifest.json` wire-format contracts under
`packages/flow-schema`, a completely different axis — see
[`docs/schemas/README.md`](../../schemas/README.md)).

## Why this is empty right now

`scaffold-monorepo` (Épica 1) is pure infrastructure scaffolding — no
business logic, no real CRUD endpoints, no real `/run` implementation yet
(see `proposal.md`'s "Out of Scope"). There is nothing real to document
until Épica 2 (control-plane-api CRUD) and Épica 5 (runtime-api `/run`)
land. This directory exists now so the target tree is complete and so
future work has an obvious, pre-agreed home rather than needing its own
"where do API docs go" discussion later.
