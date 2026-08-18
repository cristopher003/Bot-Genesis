# Delta for Studio Web

## ADDED Requirements

### Requirement: Exportación e importación de bundles

Studio MUST permitir a un usuario autenticado descargar el bundle de una BotVersion seleccionada e importar un bundle hacia un bot accesible. Studio SHALL presentar diagnósticos accionables de validación y MUST NOT representar una importación fallida como una versión creada.

#### Scenario: Descarga de versión seleccionada

- GIVEN una BotVersion persistida y seleccionada
- WHEN el usuario elige exportarla
- THEN Studio descarga un bundle válido asociado a esa versión

#### Scenario: Importación exitosa

- GIVEN un usuario con acceso a un bot y un bundle válido
- WHEN selecciona el archivo e inicia la importación
- THEN Studio muestra la nueva versión devuelta por el servidor
- AND actualiza la selección a esa instantánea

#### Scenario: Diagnóstico de bundle inválido

- GIVEN un bundle rechazado por contenido, esquema o equivalencia
- WHEN Studio recibe la respuesta de validación
- THEN muestra el error y la ubicación o causa reportada
- AND conserva la versión previamente seleccionada
