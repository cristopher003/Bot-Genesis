# Design: studio-plugin-palette

## Technical Approach

Expose plugin **metadata** from Control Plane (same env/signing rules as
standalone, no Python exec). Studio and CP compile share that catalog via
`NodeRegistry` extras. Hosted execute stays out of scope.

## Architecture Decisions

### Decision: Catalog lives in Control Plane

**Choice**: `GET /plugins/catalog` + shared loader used by compile.
**Alternatives**: Studio-only env read; static JSON in repo.
**Rationale**: One source of truth for palette + save/publish; avoids Studio/CP drift.

### Decision: Metadata-only verification

**Choice**: HMAC verify `plugin.json` + module bytes in Node; do not `import`.
**Alternatives**: Call Python loader; skip signature in CP.
**Rationale**: Fail-closed trust without RCE surface on CP.

### Decision: Hosted execute deferred

**Choice**: Document-only for draft/run hosted.
**Alternatives**: Load plugins into runtime-api now.
**Rationale**: Matches archived `node-plugins` multi-tenant/RCE boundary; priority 13 is palette+compile.

### Decision: Fix NODE_CONFIG_VALIDATORS drift

**Choice**: Align map with all `BASE_NODE_DEFINITIONS`; plugins via `extraKnownTypes`.
**Rationale**: Current map misses post-beta node kinds; blocking save for core types too.

## Data Flow

```mermaid
sequenceDiagram
  participant Studio
  participant CP as Control Plane
  participant Disk as Plugin dirs
  Studio->>CP: GET /plugins/catalog
  CP->>Disk: read plugin.json + verify sig
  CP-->>Studio: items[]
  Studio->>Studio: registry = base + catalog
  Studio->>CP: PUT draft (canvas with plugin nodes)
  CP->>Disk: catalog again
  CP->>CP: compileCanvas(registry)
  CP-->>Studio: 200 saved
```

## File Changes

| Path | Change |
|------|--------|
| `apps/control-plane-api/src/plugins/*` | New module: catalog load, controller, service |
| `apps/control-plane-api/src/bot-drafts/bot-drafts.service.ts` | Registry + extraKnownTypes |
| `apps/control-plane-api/src/bot-versions/bot-versions.service.ts` | Same |
| `apps/control-plane-api/src/bot-versions/node-config-validation.ts` | Full base map + extras |
| `packages/node-definitions/src/index.ts` | `plugin` category; `createDefaultNodeRegistry(extras?)`; helper `definitionsFromPluginCatalog` |
| `apps/studio-web/.../page.tsx` | Fetch catalog, pass registry |
| `apps/studio-web/.../StudioEditor.tsx` | Registry prop |
| `apps/studio-web/.../NodePropertiesPanel.tsx` | Registry prop + JSON form |
| `apps/studio-web/app/lib/control-plane-client.ts` | `plugins.catalog()` |
| docs + demo-echo README | Update |

## Risks / Mitigations

| Risk | Mitigation |
|------|------------|
| Expectation that playground runs plugins | Manual + short UI note |
| Signature misconfig empties catalog | Fail-closed with clear error on catalog GET |
| Triple registry drift | Same loader for catalog endpoint and compile |

## Test Plan

- Unit: catalog loader (empty, demo-echo, bad sig)
- Unit: `findNodeConfigViolation` base parity + extras
- Unit/component: registry merge; optional Studio smoke if cheap
- Manual: set env on CP, open Studio, add Demo Echo, save
