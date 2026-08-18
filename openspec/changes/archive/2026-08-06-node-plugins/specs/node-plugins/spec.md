# Spec: node-plugins

## ADDED Requirements

### Requirement: Plugin package format

Un plugin MUST ser un directorio con:

- `plugin.json` — metadatos (`schemaVersion`, `id`, `version`, `nodes[]`)
- módulo Python importable con el `entry` declarado (`module:attr`)
- `signature.sig` — hex HMAC-SHA256, salvo modo unsigned de desarrollo

Cada `nodes[]` MUST declarar `type`, `inputs`, `outputs`, `entry`.
`type` MUST ser namespaced (contener `_` o `.` de vendor) y MUST NOT
coincidir con un tipo core ya registrado en `NODE_EXECUTORS`.

#### Scenario: Valid plugin.json

- GIVEN un directorio con `plugin.json` válido y entry resoluble
- WHEN el loader lo procesa con firma válida
- THEN el tipo queda en `NODE_EXECUTORS`
- AND los ports quedan disponibles para el loader standalone

#### Scenario: Core type collision rejected

- GIVEN un plugin que declara `type: "http_tool"`
- WHEN el loader intenta registrarlo
- THEN falla fail-closed con diagnóstico de colisión
- AND `NODE_EXECUTORS["http_tool"]` no cambia

---

### Requirement: Signature verification

El loader MUST verificar `signature.sig` como HMAC-SHA256 del payload
canónico del plugin usando `BOT_GENESIS_PLUGIN_SIGNING_KEY`, excepto cuando
`BOT_GENESIS_PLUGIN_ALLOW_UNSIGNED=1` (desarrollo).

El payload canónico MUST ser el contenido UTF-8 de `plugin.json` más el
contenido del módulo de entry (bytes del archivo `.py` principal).

#### Scenario: Invalid signature rejected

- GIVEN clave de firma configurada y `signature.sig` incorrecta
- WHEN el loader procesa el plugin
- THEN el proceso falla fail-closed
- AND el tipo no se registra

#### Scenario: Unsigned allowed only with explicit flag

- GIVEN no hay clave y `BOT_GENESIS_PLUGIN_ALLOW_UNSIGNED` no es `1`
- WHEN el loader procesa un plugin
- THEN falla fail-closed pidiendo firma o flag de desarrollo

---

### Requirement: Discovery via environment

Standalone MUST descubrir plugins en los paths de
`BOT_GENESIS_PLUGIN_DIRS` (separados por `:`), cada subdirectorio hijo con
`plugin.json`.

La carga MUST ocurrir antes de `load_bundle` / `execute` en `validate`,
`run` y `serve`.

#### Scenario: Plugin executes in flow

- GIVEN un plugin `demo_echo` registrado
- AND un FlowIR `chat_input → demo_echo → chat_output`
- WHEN `execute` / `run_bundle` corre
- THEN el nodo plugin se despacha
- AND el output refleja el comportamiento del plugin
