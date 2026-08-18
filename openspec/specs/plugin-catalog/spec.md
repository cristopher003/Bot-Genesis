# Spec: plugin-catalog

## Purpose

Control Plane exposes a read-only catalog of operator-signed plugin node types
(metadata only) so Studio and compile share one source of truth.

## Requirements

### Requirement: Catalog endpoint

Control Plane MUST expose `GET /plugins/catalog` authenticated with the same
JWT guard as other org APIs (NOT `@Public`).

The response MUST be:

```json
{
  "items": [
    {
      "type": "demo_echo",
      "label": "Demo Echo",
      "description": optional string,
      "inputs": [{ "name": "in" }],
      "outputs": [{ "name": "out" }],
      "pluginId": "demo.echo",
      "pluginVersion": "1.0.0"
    }
  ]
}
```

When `BOT_GENESIS_PLUGIN_DIRS` is unset or empty, `items` MUST be `[]`.

#### Scenario: Empty catalog without plugin dirs

- GIVEN no `BOT_GENESIS_PLUGIN_DIRS`
- WHEN `GET /plugins/catalog` with valid JWT
- THEN `200` and `items: []`

#### Scenario: Catalog lists demo_echo

- GIVEN `BOT_GENESIS_PLUGIN_DIRS` pointing at `examples/plugins/demo-echo`
- AND valid `BOT_GENESIS_PLUGIN_PUBLIC_KEY` (or HMAC key / `ALLOW_UNSIGNED=1`)
- WHEN `GET /plugins/catalog` with valid JWT
- THEN `items` contains an entry with `type: "demo_echo"` and ports `in`/`out`

---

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

---

### Requirement: Compile accepts catalog types

Draft save/publish and version create MUST compile canvas with a `NodeRegistry`
that includes catalog definitions, and MUST treat catalog types as known
(no provider-contract validator unless later declared).

#### Scenario: Save draft with demo_echo

- GIVEN catalog contains `demo_echo`
- AND a canvas with `chat_input → demo_echo → chat_output`
- WHEN draft is saved / published
- THEN compile succeeds
- AND `Unknown node type "demo_echo"` is NOT returned
