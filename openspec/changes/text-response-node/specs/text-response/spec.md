# Text Response Specification

## Purpose

Define el nodo `text_response`: materializa texto fijo o plantillado en
`current_text` sin proveedor LLM ni eco implícito del input.

## Requirements

### Requirement: Template config contract

Un nodo `text_response` MUST declarar `config.template` (Canvas: `data.template`)
como string no vacío. MUST NOT aceptar propiedades adicionales en ese objeto.

#### Scenario: Valid template accepted

- GIVEN un Canvas/FlowIR con `type: text_response` y `template: "Hola"`
- WHEN se valida contra el schema vigente
- THEN la validación pasa

#### Scenario: Empty template rejected

- GIVEN `template: ""`
- WHEN se valida
- THEN la validación falla

#### Scenario: Extra property rejected

- GIVEN `config` con `template` y otra clave
- WHEN se valida
- THEN la validación falla

### Requirement: Resolve template into current_text

El executor MUST resolver placeholders con el templating compartido
(`{{input}}`, `{{text}}`, `{{variables.*}}` y claves top-level legacy) y MUST
escribir el resultado en `current_text`.

#### Scenario: Literal template

- GIVEN `template: "Bienvenido"` y cualquier input
- WHEN el nodo ejecuta
- THEN `current_text` es exactamente `Bienvenido`

#### Scenario: Placeholder from variables

- GIVEN `variables.name = "Ada"` y `template: "Hola {{variables.name}}"`
- WHEN el nodo ejecuta
- THEN `current_text` es `Hola Ada`

#### Scenario: Unresolved placeholder fails closed

- GIVEN `template: "Hola {{variables.missing}}"` sin esa variable
- WHEN el nodo ejecuta
- THEN la ejecución del flujo falla con error atribuible al nodo
- AND MUST NOT devolver éxito con plantilla a medias
