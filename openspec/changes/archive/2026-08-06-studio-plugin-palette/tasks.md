# Tasks: studio-plugin-palette

## Phase 1: Foundation

- [x] 1.1 Extender `node-definitions`: category `plugin`, `createDefaultNodeRegistry(extras?)`, helper catalog→defs
- [x] 1.2 Completar `NODE_CONFIG_VALIDATORS` vs `BASE_NODE_DEFINITIONS` + `extraKnownTypes` en `findNodeConfigViolation`
- [x] 1.3 Implementar loader metadata TS (`plugin-catalog.ts`) con HMAC / ALLOW_UNSIGNED

## Phase 2: Control Plane + Studio

- [x] 2.1 Módulo Nest `plugins` + `GET /plugins/catalog` + wiring AppModule
- [x] 2.2 bot-drafts / bot-versions: compile con registry de catálogo
- [x] 2.3 Client Studio + fetch en bot page; pasar registry a editor/panel/diagnostics
- [x] 2.4 Form genérico JSON para tipos plugin; nota límite playground/docs

## Phase 3: Tests + docs

- [x] 3.1 Tests catálogo + validators + node-definitions
- [x] 3.2 Actualizar manual, roadmap #13, README demo-echo
- [x] 3.3 verify-report
