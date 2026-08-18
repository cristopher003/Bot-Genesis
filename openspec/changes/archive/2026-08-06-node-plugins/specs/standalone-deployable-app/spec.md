# Spec delta: standalone-deployable-app

## ADDED Requirements

### Requirement: Load plugins before bundle validation

`bot-genesis-run validate|run|serve` y el lifespan de `create_app` MUST
invocar el loader de plugins (si `BOT_GENESIS_PLUGIN_DIRS` está definido)
antes de `load_bundle`, de modo que `_NODE_PORTS` / equivalencia
canvas↔FlowIR acepten tipos de plugin.

#### Scenario: Unknown plugin type without load fails

- GIVEN FlowIR con tipo `demo_echo` y sin `BOT_GENESIS_PLUGIN_DIRS`
- WHEN se valida el bundle
- THEN falla con `UNKNOWN_NODE` (o equivalente)

#### Scenario: With plugin dirs the same bundle validates

- GIVEN el mismo FlowIR y plugin firmado cargado
- WHEN se valida / ejecuta
- THEN éxito
