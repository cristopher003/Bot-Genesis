# Proposal: node-plugins

## Intent

Permitir **nodos de extensión firmados** en el runtime exportado cuando
`http_tool` no basta, **sin** introducir verticales de industria en el core
de Bot Genesis (visión de producto).

## Scope

### In Scope

- Formato de plugin local: `plugin.json` + módulo Python + `signature.sig`
- API `register_node_executor` / loader desde `BOT_GENESIS_PLUGIN_DIRS`
- Verificación HMAC-SHA256 de la firma (clave `BOT_GENESIS_PLUGIN_SIGNING_KEY`)
- Standalone: cargar plugins antes de validar/ejecutar; extender ports
- Fail-closed: colisión con tipos core, firma inválida, entry faltante
- Fixture/ejemplo fuera del core (`examples/plugins/…`)
- Docs: cuándo plugin vs `http_tool`; SDD completo
- Tests loader + execute + reject

### Out of Scope

- Palette / forms Studio
- Plugins dentro del ZIP canónico de 4 archivos
- Marketplace, hot reload, plugins JS/TS
- Ed25519 / PKI (fase 2; contrato HMAC documentado como paso intermedio)
- runtime-api multi-tenant cargando plugins arbitrarios
- Dependencias pip por plugin / sandbox / WASM
- Cualquier vertical (CV, CRM, Talent) en `packages/` core

## Capabilities

### New Capabilities

- `node-plugins`: descubrimiento, verificación de firma y registro de
  executors de nodo externos en standalone.

### Modified Capabilities

- `flow-execution`: API pública de registro; tipos plugin despachables.
- `standalone-deployable-app`: carga plugins en validate/run/serve; ports dinámicos.
- `export-import-bundle`: documentar plugins como sidecars de operador (no en ZIP).

## Approach

1. `flow_executor.plugins`: parse `plugin.json`, verify HMAC, import entry, `register_node_executor`.
2. Standalone llama al loader al inicio (CLI + lifespan) vía env.
3. `_NODE_PORTS` se actualiza desde `plugin.json` inputs/outputs.
4. Firma: HMAC-SHA256 sobre bytes canónicos del plugin; sin clave → rechazo
   salvo `BOT_GENESIS_PLUGIN_ALLOW_UNSIGNED=1` (solo desarrollo).

## Affected Areas

| Area | Impact |
|------|--------|
| `packages/flow-executor` | New plugins module + register API |
| `apps/standalone-runtime` | Load plugins; dynamic ports |
| `examples/plugins/` | Demo plugin fuera del core |
| `docs/*` | Manual + roadmap |

## Risks

| Risk | Mitigation |
|------|------------|
| Código arbitrario = RCE | Firma + dirs trusted + preferir http_tool |
| Studio no compila tipos plugin | Doc explícita; fase UI posterior |
| Presión a meter verticales en core | Proposal out-of-scope + visión |

## Rollback Plan

Quitar loader call + módulo plugins; tipos plugin vuelven a `unknown node type`.

## Success Criteria

- [ ] Plugin firmado válido se registra y ejecuta en standalone
- [ ] Firma inválida / tipo core / entry rota → fail-closed
- [ ] Ningún vertical nuevo en packages core
- [ ] SDD: exploration, proposal, specs, design, tasks, verify
