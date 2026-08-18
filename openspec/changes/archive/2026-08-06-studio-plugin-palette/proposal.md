# Proposal: studio-plugin-palette

## Intent

Los plugins firmados (`node-plugins`) ya se cargan en standalone, pero Studio
sigue siendo document-only: la paleta y el compile del Control Plane rechazan
tipos externos (`UNKNOWN_NODE`). El operador no puede diseñar flujos con
`demo_echo` (u otros) en el canvas y guardar/publicar.

Este change hace que los plugins sean **visibles en la paleta** y **compilables**
en Studio/CP, con una sola fuente de verdad de metadata.

## Scope

### In Scope

- Catálogo de plugins en Control Plane (metadata de `plugin.json`, sin ejecutar Python)
- `GET /plugins/catalog` (auth JWT)
- Studio: fetch catálogo → merge en `NodeRegistry` → paleta + diagnostics
- CP: `validateAndCompile` / publish usan el mismo catálogo
- `NODE_CONFIG_VALIDATORS`: paridad con `BASE_NODE_DEFINITIONS` + tipos plugin conocidos
- Form genérico mínimo para nodos plugin (JSON/`config` libre)
- Docs (manual, roadmap #13, README demo-echo)
- Tests unitarios catálogo + registry + compile con plugin

### Out of Scope

- Ejecutar plugins en `runtime-api` / draft playground hosted (sigue standalone)
- Palette marketplace, hot-reload, ZIP de plugins
- Ed25519 (prioridad 14)
- Forms tipados ricos por plugin / sync TS↔Python automática

## Capabilities

### New Capabilities

- `plugin-catalog`: catálogo HTTP de nodos plugin (metadata) expuesto por CP

### Modified Capabilities

- `studio-web`: paleta y propiedades consumen defs de plugin del catálogo
- `control-plane-crud`: compile/save/publish aceptan tipos del catálogo
- `node-plugins`: Studio deja de ser document-only para palette+compile

## Approach

**Catálogo CP (metadata-only):** CP lee `BOT_GENESIS_PLUGIN_DIRS` (mismas reglas
de firma HMAC / `ALLOW_UNSIGNED` que el loader Python, pero **sin**
`import`/`exec`). Studio y compile del CP consumen ese catálogo.

Draft/run hosted: documentar límite — execute solo en standalone con plugins cargados.

## Affected Modules

- `apps/control-plane-api` — módulo `plugins/`, bot-drafts, bot-versions, validators
- `packages/node-definitions` — category `plugin`, registry con extras
- `apps/studio-web` — StudioEditor, NodePropertiesPanel, bot page, client
- `docs/*`, `examples/plugins/demo-echo/README.md`

## Rollback

1. Revertir el change (módulo plugins + merges Studio/CP).
2. Sin catálogo, comportamiento vuelve a core-only (fail-closed para tipos plugin).
3. Bundles ya publicados con nodos plugin siguen siendo válidos en standalone
   si el operador monta los mismos dirs; en Studio/CP dejarán de editarse hasta reactivar.

## Success Criteria

- [x] Con `demo-echo` en `BOT_GENESIS_PLUGIN_DIRS`, Studio muestra `Demo Echo` en paleta
- [x] Guardar/publicar canvas con `demo_echo` no falla por `UNKNOWN_NODE`
- [x] Sin dirs / firma inválida: catálogo vacío o error fail-closed (sin tipos fantasma)
- [x] Docs actualizados; draft/run hosted documentado como no-ejecuta plugins
