# Task
Implementar completamente standalone-app: servidor persistente FastAPI, bundle canónico, deploy pack separado, exportación control-plane, Docker y pruebas; verificar el webchat con Firefox.

# Critical Points
- [ ] CP1: GET / muestra un webchat estático mínimo y utilizable.
- [ ] CP2: El webchat envía texto a POST /run sin incluir FlowIR.
- [ ] CP3: POST /run responde con el contrato RunResult consistente con la CLI.
- [ ] CP4: GET /health confirma que el bundle fue cargado y expone identidad/versiones no sensibles.
- [ ] CP5: El arranque falla con diagnósticos accionables ante bundle/env/runtime/equivalencia inválidos.
- [ ] CP6: El deploy pack generado contiene bundle/ y los cinco archivos operativos requeridos.
- [ ] CP7: Docker/Compose usa imagen versionada configurable, healthcheck, env_file y volúmenes.
- [ ] CP8: CLI validate/run se mantiene y serve queda disponible.
- [ ] CP9: Pruebas Python, export-import, control-plane y smoke HTTP pasan.
