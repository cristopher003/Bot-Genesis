# Design: node-plugins

## Technical Approach

Copiar el patrón `register_channel`: extension point mutable + carga al
arrancar standalone. Los plugins viven **fuera** del bundle canónico
(dirs del operador), firmados con HMAC.

```
BOT_GENESIS_PLUGIN_DIRS=/plugins/acme:/plugins/other
        │
        ▼
flow_executor.plugins.load_plugins_from_env()
        │  verify HMAC(signature.sig)
        │  import entry
        ▼
register_node_executor(type, fn)  →  NODE_EXECUTORS
standalone.register_plugin_ports(inputs, outputs)  →  _NODE_PORTS
        │
        ▼
load_bundle / execute
```

## Architecture Decisions

### Decision: Env dirs, not bundle ZIP

**Choice**: `BOT_GENESIS_PLUGIN_DIRS`  
**Alternatives**: plugins dentro del export ZIP  
**Rationale**: el loader prohíbe nested dirs; ADR export-first de 4 archivos se mantiene.

### Decision: HMAC-SHA256 now, Ed25519 later

**Choice**: HMAC con `BOT_GENESIS_PLUGIN_SIGNING_KEY`  
**Alternatives**: Ed25519 desde el día 1; sin firma  
**Rationale**: stdlib (`hmac`/`hashlib`); cumple “firmada” del roadmap; Ed25519 es evolución documentada.

### Decision: Studio document-only

**Choice**: sin palette en MVP  
**Rationale**: evita sync TS; flujos plugin se prueban en standalone / IR a mano.

### Decision: Fail-closed on core collision

**Choice**: nunca overwrite de tipos core  
**Rationale**: protege el runtime de plugins maliciosos/accidentales.

## Data Flow

```
plugin.json + module.py + signature.sig
        │
        ├─ canonical = plugin.json bytes || module bytes
        ├─ HMAC(key, canonical) == signature.sig ?
        └─ importlib → fn → NODE_EXECUTORS[type]
```

## File Changes

| File | Action | Description |
|------|--------|-------------|
| `packages/flow-executor/.../plugins.py` | Create | load + register + verify |
| `packages/flow-executor/.../nodes/__init__.py` | Modify | export register helper if needed |
| `packages/flow-executor/__init__.py` | Modify | export APIs |
| `apps/standalone-runtime/.../plugins.py` | Create | env load + port registration |
| `apps/standalone-runtime/.../loader.py` | Modify | dynamic `_NODE_PORTS` |
| `apps/standalone-runtime/.../cli.py` | Modify | load plugins early |
| `apps/standalone-runtime/.../server.py` | Modify | load plugins in lifespan |
| `examples/plugins/demo-echo/` | Create | ejemplo fuera del core |
| `docs/manual-usuario.md` | Modify | cómo usar plugins |

## Interfaces / Contracts

```python
def register_node_executor(node_type: str, fn: NodeExecutor, *, overwrite: bool = False) -> None: ...

def load_plugin_directory(path: Path, *, signing_key: bytes | None, allow_unsigned: bool) -> list[str]:
    """Returns registered node types."""

# plugin.json
{
  "schemaVersion": "2026-01",
  "id": "demo.echo",
  "version": "1.0.0",
  "nodes": [{
    "type": "demo_echo",
    "label": "Demo Echo",
    "inputs": ["in"],
    "outputs": ["out"],
    "entry": "plugin:execute"
  }]
}
```

## Testing Strategy

- Unit: HMAC verify, collision, unsigned flag
- Integration: standalone load + execute FlowIR con `demo_echo`
- Negative: bad signature, unknown without plugin dirs

## Migration / Compatibility

Sin migración. Bundles existentes sin plugins siguen iguales.
