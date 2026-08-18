# Export Import Bundle Specification

## Purpose

Define el bundle portable y editable para trasladar una BotVersion entre Control Plane, Studio y un runtime aut?nomo.

## Requirements

### Requirement: Contrato de bundle portable

El sistema MUST producir y aceptar un bundle que contenga exclusivamente `canvas.json`, `flow.ir.json`, `manifest.json` y `variables.schema.json`. `manifest.json` MUST declarar `schemaVersion`, identidad de origen no autoritativa, nodos, proveedores y `requiredEnv`; `requiredEnv` SHALL contener solo nombres de variables.

#### Scenario: Bundle exportado completo

- GIVEN una BotVersion v?lida
- WHEN se exporta como bundle
- THEN contiene los cuatro archivos JSON requeridos
- AND cada archivo es v?lido seg?n su contrato

#### Scenario: Versi?n de esquema incompatible

- GIVEN un bundle con `schemaVersion` no soportado
- WHEN se intenta validar o importar
- THEN el sistema lo rechaza con un diagn?stico de incompatibilidad

### Requirement: Exclusi?n de secretos y contenido no permitido

El exportador MUST NOT incluir valores secretos, credenciales ni archivos fuera de la lista permitida. El validador MUST rechazar un bundle que los contenga antes de su uso o persistencia.

#### Scenario: Exportaci?n sin secretos

- GIVEN una versi?n configurada con referencias a variables de entorno
- WHEN se genera el bundle
- THEN solo se exportan los nombres requeridos
- AND ning?n valor de secreto aparece en sus archivos

#### Scenario: Archivo o credencial prohibida

- GIVEN un bundle con un archivo adicional o una credencial embebida
- WHEN se valida
- THEN se rechaza identificando la entrada inv?lida

### Requirement: Integridad de Canvas y FlowIR

El bundle MUST incluir Canvas y FlowIR v?lidos y estructuralmente equivalentes. Al importar, el sistema SHALL recompilar el Canvas y MUST rechazar el bundle si el resultado diverge del FlowIR declarado.

#### Scenario: Representaciones equivalentes

- GIVEN un bundle con Canvas y FlowIR equivalentes
- WHEN se importa
- THEN supera la validaci?n de integridad

#### Scenario: Representaciones divergentes

- GIVEN un bundle cuyo FlowIR no corresponde a su Canvas
- WHEN se importa
- THEN se rechaza sin crear una versi?n

### Requirement: Loader y CLI aut?nomos

El runtime aut?nomo MUST cargar un bundle desde almacenamiento local sin requerir Control Plane ni base de datos. Su CLI SHALL permitir validar y ejecutar un bundle, y MUST comprobar las variables requeridas antes de ejecutar.

#### Scenario: Validaci?n aut?noma exitosa

- GIVEN un bundle v?lido y todas sus variables requeridas definidas
- WHEN la CLI lo valida
- THEN informa validaci?n exitosa sin conectarse a servicios externos

#### Scenario: Variable requerida ausente

- GIVEN un bundle v?lido con una variable requerida no definida
- WHEN la CLI intenta ejecutarlo
- THEN detiene la ejecuci?n e identifica el nombre faltante

### Requirement: Ejemplo Docker y round-trip

El sistema MUST proporcionar un ejemplo Docker ejecutable para un bundle y una prueba de round-trip. El round-trip SHALL preservar estructuralmente Canvas y FlowIR desde la exportaci?n hasta la importaci?n.

#### Scenario: Ejecuci?n del ejemplo

- GIVEN el ejemplo de bundle y un entorno Docker compatible
- WHEN se inicia el servicio documentado
- THEN el runtime aut?nomo carga y ejecuta el bundle

#### Scenario: Round-trip preserva el flujo

- GIVEN una BotVersion exportada e importada
- WHEN se comparan las representaciones originales e importadas
- THEN Canvas y FlowIR son estructuralmente equivalentes
