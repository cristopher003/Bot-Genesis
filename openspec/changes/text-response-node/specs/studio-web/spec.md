# Studio Web Specification (Delta)

## ADDED Requirements

### Requirement: Text response in palette and inspector

Studio MUST listar `text_response` en la paleta (vía node-definitions) y MUST
ofrecer un inspector con campo de plantilla que persiste en
`canvas.nodes[].data.template`.

#### Scenario: Add text_response with default template

- GIVEN el editor abierto
- WHEN el usuario añade “Text Response”
- THEN el nodo aparece con `data.template` no vacío (seed por defecto)

#### Scenario: Edit template in inspector

- GIVEN un nodo `text_response` seleccionado
- WHEN el usuario cambia la plantilla en el inspector
- THEN `canvas.nodes[].data.template` refleja el nuevo valor
