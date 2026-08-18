# Studio Version Save Specification

## Purpose

Define el contrato de creación desde Studio de instantáneas inmutables que contienen el Canvas y su FlowIR compilado.

## Requirements

### Requirement: Instantánea dual inmutable

Cada guardado aceptado MUST crear una nueva BotVersion que almacene conjuntamente el Canvas validado y su FlowIR validado. Una BotVersion persistida MUST NOT poder modificarse ni eliminarse mediante Studio.

#### Scenario: Creación conserva ambas representaciones

- GIVEN un Canvas y FlowIR válidos enviados desde Studio
- WHEN la API confirma la creación de versión
- THEN la versión recuperada contiene ambos artefactos asociados a la misma versión

#### Scenario: Guardado posterior no altera historial

- GIVEN una versión `v1` ya persistida
- WHEN se guarda un Canvas modificado como `v2`
- THEN los artefactos de `v1` permanecen sin cambios

### Requirement: Versionado asignado por servidor

Studio MUST tratar la versión como un valor asignado por el servidor y SHALL usar el valor devuelto para seleccionar la instantánea creada. Studio MUST NOT calcular, reservar ni actualizar versiones existentes.

#### Scenario: Servidor asigna el siguiente parche

- GIVEN la última versión de un bot es `1.2.3`
- WHEN Studio solicita guardar una instantánea válida
- THEN Studio recibe y selecciona la nueva versión `1.2.4`

#### Scenario: Cliente no controla la versión

- GIVEN un cliente que envía una versión propuesta o desactualizada
- WHEN solicita la creación
- THEN la versión persistida es la asignada por el servidor, no la propuesta por el cliente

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
