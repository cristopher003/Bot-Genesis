# Exploration: node-plugins

## Pregunta

¿Cómo extender el runtime con nodos custom **sin** meter verticales en el
core, cuando `http_tool` no alcanza (lógica in-process, transforms, adapters)?

## Hallazgos

1. Tres registros estáticos desacoplados: `NODE_EXECUTORS` (Python),
   `NodeRegistry` (TS Studio), `_NODE_PORTS` (standalone loader).
2. `FlowNode.type` en schema es string libre — el rechazo es en executor/loader.
3. Manifest **no** declara plugins; bundle allowlist = 4 JSON (sin dirs anidados).
4. Precedente de extensión: `register_channel` en standalone.
5. Tests ya mutan `NODE_EXECUTORS` — el dict es el extension point natural.

## Alternativas

| Opción | Pros | Contras | Decisión |
|--------|------|---------|---------|
| A. Plugin en ZIP del bundle | Ship bot+plugin juntos | Rompe contrato 4 archivos | Rechazada MVP |
| B. Dirs vía env + register en NODE_EXECUTORS | Igual que secretos/canales | Studio desfasado | **Elegida** |
| C. Solo documentar http_tool | Cero código | No cumple roadmap #11 | Rechazada |
| D. Marketplace + hot reload | Producto “app store” | Fuera de alcance | Rechazada |

## MVP elegido

Standalone (y CLI) carga plugins desde `BOT_GENESIS_PLUGIN_DIRS`.
Cada plugin: `plugin.json` + módulo Python + `signature.sig` (HMAC-SHA256).
Studio: document-only (sin paleta). Firma verificable cuando hay clave.

## Open questions (cerradas)

- ¿Firma en MVP? Sí, HMAC con clave de operador (Ed25519 = fase 2).
- ¿runtime-api hosted? No — solo standalone/export primero.
- ¿Vertical de ejemplo en core? No — fixture de test / `examples/plugins/`.
