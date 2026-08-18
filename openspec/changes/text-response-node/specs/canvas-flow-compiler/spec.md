# Canvas Flow Compiler Specification (Delta)

## ADDED Requirements

### Requirement: Compile text_response nodes

El compilador MUST admitir nodos `text_response` y MUST copiar
`canvas.nodes[].data` (incluido `template`) a `flow.ir` `config` sin
transformación semántica.

#### Scenario: text_response maps template

- GIVEN un Canvas con `text_response` y `data.template = "Hola {{input}}"`
- WHEN se compila
- THEN el FlowIR resultante tiene el mismo `config.template`
