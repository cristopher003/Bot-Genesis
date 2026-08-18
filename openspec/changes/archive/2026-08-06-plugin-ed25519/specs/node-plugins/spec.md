# Spec delta: node-plugins

## MODIFIED Requirements

### Requirement: Plugin package format

Un plugin MUST ser un directorio con:

- `plugin.json` — metadatos (`schemaVersion`, `id`, `version`, `nodes[]`)
- módulo Python importable con el `entry` declarado (`module:attr`)
- `signature.sig` — firma del payload canónico, salvo modo unsigned de desarrollo

Cada `nodes[]` MUST declarar `type`, `inputs`, `outputs`, `entry`.
`type` MUST be namespaced (contener `_` o `.` de vendor) y MUST NOT
coincidir con un tipo core ya registrado en `NODE_EXECUTORS`.

`signature.sig` MUST usar uno de:

- Ed25519 (preferido): texto `ed25519:` + hex de la firma (64 bytes → 128 hex)
- HMAC-SHA256 (legacy): hex del digest (32 bytes → 64 hex), sin prefijo

#### Scenario: Valid plugin.json with Ed25519

- GIVEN un directorio con `plugin.json` válido, entry resoluble y `signature.sig` Ed25519 válida
- AND `BOT_GENESIS_PLUGIN_PUBLIC_KEY` configurada
- WHEN el loader lo procesa
- THEN el tipo queda en `NODE_EXECUTORS`

#### Scenario: Core type collision rejected

- GIVEN un plugin que declara `type: "http_tool"`
- WHEN el loader intenta registrarlo
- THEN falla fail-closed con diagnóstico de colisión
- AND `NODE_EXECUTORS["http_tool"]` no cambia

---

### Requirement: Signature verification

El loader MUST verificar `signature.sig` contra el payload canónico:

- Payload canónico MUST ser `plugin.json` bytes + `0x0A` (`\n`) + bytes del módulo de entry.
- Si el archivo comienza con `ed25519:` (case-insensitive prefix), MUST verificar
  Ed25519 con `BOT_GENESIS_PLUGIN_PUBLIC_KEY` (hex de 32 bytes de clave pública raw).
- En caso contrario MUST verificar HMAC-SHA256 con `BOT_GENESIS_PLUGIN_SIGNING_KEY`.
- Si el algoritmo detectado no tiene la clave correspondiente, MUST fail-closed.
- Si no hay pubkey ni signing key, MUST exigir `BOT_GENESIS_PLUGIN_ALLOW_UNSIGNED=1`.

#### Scenario: Invalid Ed25519 signature rejected

- GIVEN pubkey configurada y `signature.sig` Ed25519 incorrecta
- WHEN el loader procesa el plugin
- THEN falla fail-closed y el tipo no se registra

#### Scenario: Legacy HMAC still accepted

- GIVEN `BOT_GENESIS_PLUGIN_SIGNING_KEY` y `signature.sig` HMAC hex válida (sin prefijo)
- WHEN el loader procesa el plugin
- THEN el tipo se registra

#### Scenario: Unsigned allowed only with explicit flag

- GIVEN no hay pubkey ni signing key y `ALLOW_UNSIGNED` no es `1`
- WHEN el loader procesa un plugin
- THEN falla fail-closed
