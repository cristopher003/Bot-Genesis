# Flow Execution Specification (Delta)

## ADDED Requirements

### Requirement: text_response node dispatch

`flow_executor` MUST despachar `FlowNode.type === "text_response"` a un
executor dedicado registrado en `NODE_EXECUTORS`.

#### Scenario: Dedicated executor invoked

- GIVEN un FlowIR lineal `chat_input -> text_response -> chat_output`
- WHEN `execute` corre con éxito
- THEN el executor de `text_response` se invoca una vez
- AND `ExecutionResult.output.text` refleja el template resuelto
