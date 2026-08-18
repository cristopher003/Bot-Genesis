# Delta for Studio Web

## ADDED Requirements

### Requirement: Inspector de propiedades de nodo

Al seleccionar un nodo, Studio MUST mostrar un panel de propiedades. Para `llm`, `stt`, `tts` y `http_tool`, MUST ofrecer formularios tipados (required + optional) según schemas `@bot-genesis/provider-contracts` 2026-01, y MUST escribir cambios en `canvas.nodes[].data`. Para `chat_input`/`chat_output`, MUST NOT exigir formulario de proveedor y MAY dejar `data` vacío. Campos `apiKeyEnvVar`/`authEnvVar` MUST aceptar solo nombres de env var y MUST NOT pedir ni persistir secretos.

#### Scenario: Selección abre el inspector

- GIVEN un bot abierto con al menos un nodo
- WHEN el usuario selecciona un nodo
- THEN Studio muestra el panel de propiedades de ese nodo

#### Scenario: Edición de LLM persiste en node.data

- GIVEN un nodo `llm` seleccionado
- WHEN el usuario completa required (`schemaVersion`, `provider`, `model`) y opcionales permitidos
- THEN `canvas.nodes[].data` refleja esos valores

#### Scenario: Formularios STT, TTS y http_tool

- GIVEN un nodo `stt`, `tts` o `http_tool` seleccionado
- WHEN el usuario edita su configuración
- THEN Studio muestra los campos required del schema correspondiente
- AND persiste valores en `canvas.nodes[].data`

#### Scenario: Chat I/O sin formulario de proveedor

- GIVEN un nodo `chat_input` o `chat_output` seleccionado
- WHEN Studio presenta el panel
- THEN no exige formulario de proveedor
- AND permite `data` vacío

#### Scenario: Credenciales solo como nombre de env var

- GIVEN un nodo con `apiKeyEnvVar` o `authEnvVar`
- WHEN el usuario configura credenciales
- THEN Studio acepta un nombre de variable de entorno
- AND MUST NOT solicitar ni guardar el secreto

## MODIFIED Requirements

### Requirement: Editor Canvas de seis nodos

Studio MUST ofrecer un editor React Flow con `chat_input`, `llm`, `http_tool`, `stt`, `tts` y `chat_output`; SHALL conservar el Canvas editable mientras no se guarde y MUST aplicar las reglas de puertos del registro. La configuración de un nodo proveedor MUST hacerse vía inspector y MUST residir en `canvas.nodes[].data`.
(Previously: «configura un nodo» sin exigir inspector ni `node.data`)

#### Scenario: Edición de un flujo

- GIVEN un bot abierto en Studio
- WHEN el usuario añade nodos, los conecta y configura un proveedor desde el inspector
- THEN el Canvas refleja nodos, enlace y `data` de configuración

#### Scenario: Conexión inválida no se crea

- GIVEN dos puertos no compatibles
- WHEN el usuario intenta conectarlos
- THEN Studio rechaza la conexión y conserva el Canvas anterior

### Requirement: Guardado desde Studio

Studio MUST validar configs de nodos proveedor con `@bot-genesis/provider-contracts` en cliente antes o al guardar. MUST compilar y validar el Canvas antes de crear una versión. Tras éxito, SHALL seleccionar la versión devuelta y actualizar el estado guardado (Canvas + FlowIR). Config inválida MUST mostrarse y MUST NOT persistirse como versión válida en silencio.
(Previously: sin validación cliente de provider-contracts ni escenarios de config proveedor)

#### Scenario: Guardado exitoso

- GIVEN un Canvas compilable y válido
- WHEN el usuario guarda
- THEN Studio solicita una nueva versión y muestra su versión asignada

#### Scenario: Guardado con config LLM válida

- GIVEN un Canvas con `llm` cuyo `data` cumple el schema LLM
- WHEN el usuario guarda
- THEN Studio compila a FlowIR con ese `config`
- AND crea la nueva versión

#### Scenario: Config proveedor inválida no se guarda en silencio

- GIVEN un nodo proveedor con `data` inválido (p. ej. `{}` o required ausentes)
- WHEN el usuario intenta guardar
- THEN Studio muestra error de validación accionable
- AND no marca guardado ni crea versión válida

#### Scenario: Error de guardado

- GIVEN un fallo de validación o de red al guardar
- WHEN Studio recibe el error
- THEN muestra el error y conserva el Canvas editable sin marcarlo como guardado
