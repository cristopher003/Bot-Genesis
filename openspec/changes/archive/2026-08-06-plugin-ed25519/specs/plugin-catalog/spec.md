# Spec delta: plugin-catalog

## MODIFIED Requirements

### Requirement: Metadata-only load (no code execution)

The catalog loader MUST verify `signature.sig` under the **same algorithm
rules** as standalone (`ed25519:` + pubkey, or HMAC + signing key, or
unsigned flag) and MUST NOT import or execute plugin Python.

#### Scenario: Catalog lists demo_echo with Ed25519

- GIVEN `BOT_GENESIS_PLUGIN_DIRS` pointing at `examples/plugins/demo-echo`
- AND valid `BOT_GENESIS_PLUGIN_PUBLIC_KEY` for that plugin
- WHEN `GET /plugins/catalog` with valid JWT
- THEN `items` contains `type: "demo_echo"`

#### Scenario: Invalid signature fails closed

- GIVEN signing material set and wrong `signature.sig`
- WHEN the catalog is built
- THEN the load fails fail-closed (MUST NOT silently register the type)
