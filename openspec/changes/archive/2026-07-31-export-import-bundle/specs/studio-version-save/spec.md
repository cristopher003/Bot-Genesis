# Delta for Studio Version Save

## ADDED Requirements

### Requirement: Importación como instantánea dual nueva

La importación aceptada MUST crear una nueva BotVersion inmutable que almacene el Canvas y FlowIR validados del bundle. El sistema SHALL asignar la versión en el servidor y MUST NOT modificar una instantánea existente ni confiar en una versión declarada por el bundle.

#### Scenario: Bundle importado crea representación dual

- GIVEN un bundle válido para un bot existente
- WHEN la importación es aceptada
- THEN la versión creada almacena Canvas y FlowIR asociados
- AND recibe una versión asignada por el servidor

#### Scenario: Importación preserva el historial

- GIVEN un bot con una versión existente
- WHEN se importa un bundle válido
- THEN se añade una nueva instantánea
- AND los artefactos de la versión anterior permanecen sin cambios

#### Scenario: Bundle con versión no autoritativa

- GIVEN un bundle que declara una versión de origen
- WHEN se importa válidamente
- THEN la versión persistida es la siguiente asignada por el servidor
- AND no sobrescribe la versión declarada ni una existente
