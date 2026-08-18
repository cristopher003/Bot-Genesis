# Exploration: studio-plugin-palette

## Exploration: studio-plugin-palette

### Current State

Studio lista solo `createDefaultNodeRegistry()` en `StudioEditor` (paleta
click-to-add, sin drag-drop). Compile canvas→FlowIR (`compileCanvas`) y CP
(`validateAndCompile` + `NODE_CONFIG_VALIDATORS`) rechazan tipos desconocidos
con `UNKNOWN_NODE` / unknown node type. Plugins firmados existen solo en
standalone (`BOT_GENESIS_PLUGIN_*`); `node-plugins` dejó Studio document-only.
Draft/run hosted (runtime-api) no carga plugins.

### Affected Areas

- `packages/node-definitions/src/index.ts` — registry extensible para defs plugin
- `packages/flow-schema/src/canvas-compiler.ts` — ya acepta registry inyectable
- `apps/studio-web/.../StudioEditor.tsx` + `NodePropertiesPanel.tsx` + bot page
- `apps/control-plane-api` bot-drafts / bot-versions / node-config-validation
- `apps/studio-web/app/lib/control-plane-client.ts` — fetch catálogo
- `examples/plugins/demo-echo/` + docs (manual/roadmap)
- runtime-api — **fuera** salvo follow-up execute hosted

### Approaches

1. **Studio lee manifests locales/env** — Pros: rápido en Studio. Cons: CP
   sigue fallando en save. Effort: Low (pero incompleto).
2. **Control Plane sirve catálogo metadata; Studio fetch** — Pros: una fuente
   de verdad palette+compile. Cons: draft/run hosted sigue sin ejecutar.
   Effort: Medium.
3. **Registro estático / org setting** — Pros: stub simple. Cons: no descubre
   plugins del operador. Effort: Low.

### Recommendation

**Enfoque 2 (catálogo CP)**. Compile OK en Studio/CP; execute en standalone.
Draft/run hosted = out of scope explícito.

### Risks

- Triple registry: palette OK pero publish falla si solo se toca Studio
- `NODE_CONFIG_VALIDATORS` como hard-gate adicional
- Expectativa de playground hosted = execute (documentar límite)
- Forms genéricos pobres para config rica de plugins

### Ready for Proposal

Yes — alcance palette + compile vía catálogo metadata; execute hosted diferido.
