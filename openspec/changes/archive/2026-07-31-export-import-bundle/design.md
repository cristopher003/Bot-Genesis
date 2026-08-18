# Design: Export/import bundle

## Technical Approach
`@bot-genesis/export-import` becomes the canonical bundle codec: it creates, reads and validates a directory (or ZIP transport) containing exactly `canvas.json`, `flow.ir.json`, `manifest.json` and `variables.schema.json`. The editable Canvas and executable IR remain JSON; import is fail-closed and delegates persistence/version allocation to the existing `BotVersionsService.create`.

## Architecture Decisions

| Decision | Choice | Alternatives considered | Rationale |
|---|---|---|---|
| Bundle format | Canonical directory; ZIP only as HTTP download/upload envelope | Opaque single JSON, Docker image | Files stay editable and inspectable; ZIP does not change the validated logical bundle. |
| Manifest/env | Derive from validated FlowIR plus node/provider registry; emit names and metadata only | Trust client manifest, copy process env | Prevents stale claims and secret leakage. `requiredEnv` must equal ordered unique `variables.required[].name`. |
| Import authority | CP revalidates, recompiles Canvas, compares normalized IR, then calls `createNextPatch` | Persist supplied IR, mutate source version | Preserves current dual-snapshot and immutable-version guarantees. |
| Shared validation | TypeScript codec validates schemas and filesystem policy; Python loader reuses JSON schemas through `flow_schema` | Duplicate validation rules | CP/Studio share package conventions; standalone stays independently deployable and uses canonical schemas. |

## Data Flow

```mermaid
sequenceDiagram
  participant S as Studio
  participant CP as Control Plane
  participant C as Bundle codec
  participant DB as Postgres
  S->>CP: GET /bots/:id/versions/:version/export
  CP->>DB: org-scoped version lookup
  CP->>C: derive + validate four documents
  C-->>S: application/zip bundle
  S->>CP: POST /bots/:id/versions/import (bundle)
  CP->>C: parse, allowlist, schema + secret scan
  CP->>CP: compile Canvas; compare normalized FlowIR
  CP->>DB: createNextPatch transaction
  CP-->>S: 201 new BotVersion / 400 diagnostics
```

The codec rejects traversal, symlinks, duplicate entries, oversized files, unknown files, binary payloads, and values in secret-designated configuration fields. It accepts only the four JSON filenames; optional generated Docker/README assets are generated outside the import payload. Derivation maps node types to capabilities/providers/environment declarations through `node-definitions`/`provider-contracts`, not through Canvas labels or client input.

## File Changes

| File | Action | Description |
|---|---|---|
| `packages/export-import/src/index.ts` | Modify | Replace stubs with bundle contracts, codec, derivation and diagnostics exports. |
| `packages/export-import/src/bundle.ts` | Create | Directory/ZIP serialization, strict entry policy and schema validation. |
| `packages/export-import/src/derive-manifest.ts` | Create | Deterministic manifest and variable declaration derivation. |
| `packages/export-import/test/bundle.test.ts` | Create | Codec, secret rejection and deterministic derivation tests. |
| `apps/control-plane-api/src/bot-versions/bot-versions.controller.ts` | Modify | Add authenticated export and multipart import routes. |
| `apps/control-plane-api/src/bot-versions/bot-versions.service.ts` | Modify | Org-scoped export and fail-closed import before `createNextPatch`. |
| `apps/control-plane-api/src/bot-versions/*.spec.ts` | Modify | Authorization, invalid-bundle and immutable-import coverage. |
| `apps/studio-web/app/lib/control-plane-client.ts` | Modify | Binary export and multipart import methods; omit JSON content type for `FormData`. |
| `apps/studio-web/app/projects/[projectId]/bots/[botId]/page.tsx` | Modify | Export selected persisted version; file picker/import diagnostics. |
| `apps/standalone-runtime/src/standalone_runtime/{loader,cli}.py` | Create | Load four files, validate schemas/env and invoke executor. |
| `apps/standalone-runtime/pyproject.toml` | Modify | Register `bot-genesis-run` CLI entry point. |
| `apps/standalone-runtime/Dockerfile` | Create | Minimal runtime image copying a mounted/baked bundle. |
| `examples/exported-bot/` | Create | Valid fixture bundle and `.env.example` containing names only. |
| `docker-compose.bundle.yml` | Create | Isolated standalone demonstration, separate from platform compose. |

## Interfaces / Contracts

`GET /bots/:botId/versions/:version/export` returns `application/zip`; missing/cross-org resources return 404. `POST /bots/:botId/versions/import` accepts one `multipart/form-data` field, `bundle`, and returns `201 BotVersion`; malformed, unsafe, unsupported-schema or divergent bundles return `400 { message, field?, details[] }`. Import never accepts a version field: the server allocates it.

`load_bundle(path, environ)` returns validated Canvas, FlowIR, Manifest and variables, and raises a structured validation error if a required environment name is absent or blank. CLI commands are `validate <bundle-dir>` and `run <bundle-dir> --input <json>`; neither contacts CP or a database.

## Testing Strategy

| Layer | What to Test | Approach |
|---|---|---|
| Unit | derivation, canonical serialization, filename/secret rejection | Vitest fixtures and negative cases |
| Integration | CP auth/org isolation, recompilation/equivalence, new immutable version | Nest integration tests with multipart bundle |
| E2E | Studio download/upload diagnostics; standalone CLI/Docker | Browser flow, pytest CLI fixture, Compose smoke test |
| Roundtrip | Canvas → export → import → export | Compare canonical Canvas and normalized FlowIR; assert no secret value exists |

## Migration / Rollout
No database migration or feature flag is required. New routes are additive; unsupported `schemaVersion` is rejected explicitly. The standalone compose file remains separate from `docker-compose.yml`.

## Open Questions
- [ ] Confirm the provider-contract API that maps each provider configuration to required environment variable metadata.
