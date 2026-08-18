# Export-Import Bundle Specification (Delta)

## ADDED Requirements

### Requirement: Bundles may include text_response

Un bundle exportado MUST poder incluir nodos `text_response` schema-válidos.
La importación MUST rechazar configs inválidos del nodo vía validación de
FlowIR existente.

#### Scenario: Valid bundle with text_response imports

- GIVEN un zip con FlowIR que contiene `text_response` válido
- WHEN se importa
- THEN la importación tiene éxito

#### Scenario: Invalid template rejected on import

- GIVEN un FlowIR con `text_response` y `template` vacío
- WHEN se valida/importa
- THEN la operación falla por validación de schema
