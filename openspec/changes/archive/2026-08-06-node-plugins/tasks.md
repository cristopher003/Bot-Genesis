# Tasks: node-plugins

## 1. Flow executor plugin API

- [x] 1.1 Crear `flow_executor/plugins.py` (HMAC, load dir, register)
- [x] 1.2 Exportar `register_node_executor` / `load_plugin_directory` desde el paquete
- [x] 1.3 Tests unitarios: firma ok/fail, colisión core, unsigned flag

## 2. Standalone wiring

- [x] 2.1 Módulo `standalone_runtime/plugins.py` (env dirs + ports)
- [x] 2.2 Extender `_NODE_PORTS` de forma mutable
- [x] 2.3 Llamar loader en CLI validate/run/serve y lifespan `create_app`
- [x] 2.4 Test integración execute con plugin

## 3. Ejemplo + docs

- [x] 3.1 `examples/plugins/demo-echo/` + signature.sig
- [x] 3.2 Manual usuario + roadmap #11 DONE
- [x] 3.3 verify-report
