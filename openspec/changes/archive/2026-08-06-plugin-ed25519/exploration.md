# Exploration: plugin-ed25519

## Exploration: plugin-ed25519

### Current State

Firma HMAC-SHA256 simétrica en Python (`flow_executor.plugins`) y CP
(`plugin-catalog.ts`). Env: `BOT_GENESIS_PLUGIN_SIGNING_KEY`,
`ALLOW_UNSIGNED`, `PLUGIN_DIRS`. Payload: `plugin.json + "\n" + module`.
`signature.sig` = hex HMAC 64 chars. Ed25519 diferido en `node-plugins`.

### Affected Areas

- `packages/flow-executor/python/flow_executor/plugins.py` — dual verify/sign
- `apps/control-plane-api/src/plugins/plugin-catalog.ts` — espejo
- tests Python/CP/standalone, `examples/plugins/demo-echo/`
- specs `node-plugins` + docs/manual/roadmap
- CLI mínimo keygen/sign (sin UI Studio)

### Approaches

1. **Solo Ed25519 (breaking)** — Effort Low/Med, rompe deploys HMAC.
2. **Dual con prefijo `ed25519:` + pubkey env** — Effort Med, migración segura.
3. **Ed25519 nuevos + HMAC warning forever** — Effort Med, peor hardening.

### Recommendation

**Dual (2):** preferir Ed25519; HMAC legacy por formato sin prefijo.
Runtime/CP solo necesitan pubkey. Re-firmar demo-echo a Ed25519.

### Risks

- Drift CP↔Python; formato ambiguo sin prefijo; nueva dep `cryptography`.

### Ready for Proposal

Yes.
