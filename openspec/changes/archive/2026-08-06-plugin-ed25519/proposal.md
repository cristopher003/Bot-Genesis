# Proposal: plugin-ed25519

## Intent

Evolucionar la firma de plugins de HMAC simétrico a **Ed25519**, de modo que
Control Plane y standalone verifiquen con **clave pública** (sin compartir el
secreto de firma). Mantener HMAC como puente de migración.

## Scope

### In Scope

- Dual verify/sign: Ed25519 (`ed25519:<hex>`) + HMAC legacy (hex sin prefijo)
- Env: `BOT_GENESIS_PLUGIN_PUBLIC_KEY` (hex 32 bytes); HMAC sigue con `SIGNING_KEY`
- Sync Python loader + CP catalog
- Re-firmar `demo-echo` con Ed25519; conservar tests HMAC en fixtures
- CLI mínimo: `python -m flow_executor.plugin_cli keygen|sign`
- Specs/docs/roadmap #14
- Dep `cryptography` en flow-executor

### Out of Scope

- Quitar HMAC por completo (follow-up)
- Marketplace / UI Studio de keygen
- Certificados X.509 / PKI enterprise
- Rotación automática de claves

## Capabilities

### Modified Capabilities

- `node-plugins`: verificación de firma admite Ed25519 (+ HMAC legacy)
- `plugin-catalog` (CP): mismas reglas de firma que standalone

## Approach

Prefijo en `signature.sig` detecta el algoritmo. Payload canónico sin cambio
(`plugin.json` + `\n` + módulo). Fail-closed si el alg no tiene clave
correspondiente. `ALLOW_UNSIGNED=1` intacto.

## Affected Modules

- `packages/flow-executor` (plugins.py, plugin_cli.py, tests, pyproject)
- `apps/control-plane-api/src/plugins/*`
- `examples/plugins/demo-echo/`
- docs + openspec specs

## Rollback

Revertir change; restaurar `signature.sig` HMAC de demo-echo; quitar
`PUBLIC_KEY` de env docs. HMAC-only vuelve a ser el único camino.

## Success Criteria

- [x] demo-echo verifica con pubkey Ed25519 en Python y CP
- [x] Fixture HMAC legacy sigue pasando
- [x] Firma inválida / pubkey ausente → fail-closed
- [x] CLI keygen + sign documentado
- [x] Roadmap #14 DONE
