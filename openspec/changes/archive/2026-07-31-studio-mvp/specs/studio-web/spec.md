# Studio Web Specification

## Purpose

Define la experiencia web autenticada para navegar bots, editar su Canvas y ejecutar pruebas textuales.

## Requirements

### Requirement: Sesión y navegación de Studio

Studio MUST autenticar mediante la API JWT existente y SHALL permitir al usuario autenticado navegar Proyecto → Bot → versión. Studio MUST NOT mostrar recursos fuera de la organización del token.

#### Scenario: Inicio de sesión y apertura de bot

- GIVEN credenciales válidas y un bot perteneciente a la organización
- WHEN el usuario inicia sesión y selecciona el bot
- THEN Studio muestra el editor para ese bot

#### Scenario: Recurso ajeno no se expone

- GIVEN un enlace a un bot de otra organización
- WHEN un usuario autenticado intenta abrirlo
- THEN Studio muestra el estado de no encontrado o acceso denegado sin datos del bot

### Requirement: Editor Canvas de seis nodos

Studio MUST ofrecer un editor React Flow con `chat_input`, `llm`, `http_tool`, `stt`, `tts` y `chat_output`; SHALL conservar el Canvas editable mientras no se guarde y MUST aplicar las reglas de puertos del registro de nodos.

#### Scenario: Edición de un flujo

- GIVEN un bot abierto en Studio
- WHEN el usuario añade nodos compatibles, los conecta y configura un nodo
- THEN el Canvas refleja sus nodos, enlace y configuración

#### Scenario: Conexión inválida no se crea

- GIVEN dos puertos no compatibles
- WHEN el usuario intenta conectarlos
- THEN Studio rechaza la conexión y conserva el Canvas anterior

### Requirement: Guardado desde Studio

Studio MUST compilar y validar el Canvas antes de crear una versión. Tras una creación exitosa, SHALL seleccionar la versión devuelta y actualizar el estado guardado con el Canvas y FlowIR de esa versión.

#### Scenario: Guardado exitoso

- GIVEN un Canvas compilable y válido
- WHEN el usuario guarda
- THEN Studio solicita una nueva versión y muestra su versión asignada

#### Scenario: Error de guardado

- GIVEN un fallo de validación o de red al guardar
- WHEN Studio recibe el error
- THEN muestra el error y conserva el Canvas editable sin marcarlo como guardado

### Requirement: Playground de texto

El playground MUST aceptar exclusivamente entrada textual y MUST ejecutar una versión persistida seleccionada mediante el proxy de ejecución existente. Studio SHALL mostrar el resultado, error o traceId recibido.

#### Scenario: Ejecución textual exitosa

- GIVEN una versión guardada seleccionada y texto de entrada
- WHEN el usuario ejecuta el playground
- THEN Studio envía el texto a la ruta de ejecución y muestra su salida

#### Scenario: Sin versión persistida

- GIVEN un Canvas nuevo o cambios sin guardar
- WHEN el usuario intenta ejecutar
- THEN Studio no invoca la ejecución y solicita guardar o seleccionar una versión
