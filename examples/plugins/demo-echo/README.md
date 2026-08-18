# Demo Echo plugin

Ejemplo **fuera del core** de un nodo firmado (`demo_echo`) con **Ed25519**.

## Claves de prueba (solo desarrollo)

```bash
export BOT_GENESIS_PLUGIN_PUBLIC_KEY=81dfefc6606d8341964cb7bfe916c4737d6c215bf8a658c43f9c7a5a3bf6d2e0
# Firma: examples/plugins/demo-echo/signature.sig (prefijo ed25519:)
# Private seed (solo para regenerar firma; NO montar en runtime):
# BOT_GENESIS_PLUGIN_PRIVATE_KEY=1cca51636e751bc86de836806e1c1b753a0588ea49548e2946641545b609d254
```

## Uso (standalone)

```bash
export BOT_GENESIS_PLUGIN_DIRS=/ruta/a/examples/plugins/demo-echo
export BOT_GENESIS_PLUGIN_PUBLIC_KEY=81dfefc6606d8341964cb7bfe916c4737d6c215bf8a658c43f9c7a5a3bf6d2e0
# o desarrollo sin firma:
# export BOT_GENESIS_PLUGIN_ALLOW_UNSIGNED=1

uv run bot-genesis-run validate ./tu-bundle
```

HMAC legacy (`BOT_GENESIS_PLUGIN_SIGNING_KEY` + `signature.sig` hex sin prefijo)
sigue aceptado para migración.

## Studio (paleta + compile)

Configura las mismas variables en el **Control Plane**. Studio consulta
`GET /plugins/catalog`. El playground hosted no ejecuta plugins — usa standalone.

## Keygen / firmar

```bash
cd packages/flow-executor
uv run python -m flow_executor.plugin_cli keygen
export BOT_GENESIS_PLUGIN_PRIVATE_KEY=...   # del keygen
uv run python -m flow_executor.plugin_cli sign ../../examples/plugins/demo-echo
```
