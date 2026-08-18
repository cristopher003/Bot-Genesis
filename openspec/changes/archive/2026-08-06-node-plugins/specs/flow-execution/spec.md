# Spec delta: flow-execution

## ADDED Requirements

### Requirement: Public node executor registration

`flow_executor` MUST exponer `register_node_executor(type, fn)` que escribe
en el mismo dict `NODE_EXECUTORS` usado por el compiler.

MUST rechazar registro si `type` ya existe (core o plugin previo), salvo
que se pase `overwrite=False` por defecto.

#### Scenario: Registered type is dispatchable

- GIVEN `register_node_executor("acme_echo", fn)`
- WHEN un FlowIR incluye un nodo `acme_echo`
- THEN el compiler despacha a `fn`
- AND no reporta `unknown node type`
