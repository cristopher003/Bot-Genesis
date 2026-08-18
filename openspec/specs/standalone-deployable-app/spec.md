# Standalone Deployable App Specification

## Purpose

Defines plugin loading hooks for the standalone runtime (`bot-genesis-run`) so
operator-signed node plugins are available before bundle validation and execution.

## Requirements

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

### Requirement: Published image for deploy packs

The standalone runtime image referenced by generated deploy packs
(`ghcr.io/bot-genesis/standalone-runtime:<version>`) MUST be producible by the
repository release workflow from `VERSION` / tag `vX.Y.Z`.

Local `docker build` remains a valid fallback when the registry image is
unavailable.

#### Scenario: Deploy docs mention both paths

- GIVEN `docs/runbooks/standalone-deploy.md`
- WHEN an operator reads the start section
- THEN both registry pull (after release) and local build are documented

### Requirement: Standalone waiting sessions endpoint

The standalone serve app MUST expose `GET /sessions/waiting` that lists waiting
sessions for `manifest.botId` as scope. Response shape MUST match
`{ "items": WaitingSession[] }`.

#### Scenario: Standalone lists waiting after await

- GIVEN a served bundle whose session store has a waiting row for the botId
- WHEN GET `/sessions/waiting` is called
- THEN the response includes that sessionId and reason
