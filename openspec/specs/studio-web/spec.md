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

Studio MUST ofrecer un editor React Flow con `chat_input`, `llm`, `http_tool`, `stt`, `tts` y `chat_output`; SHALL conservar el Canvas editable mientras no se guarde y MUST aplicar las reglas de puertos del registro. La configuración de un nodo proveedor MUST hacerse vía inspector y MUST residir en `canvas.nodes[].data`.

#### Scenario: Edición de un flujo

- GIVEN un bot abierto en Studio
- WHEN el usuario añade nodos, los conecta y configura un proveedor desde el inspector
- THEN el Canvas refleja nodos, enlace y `data` de configuración

#### Scenario: Conexión inválida no se crea

- GIVEN dos puertos no compatibles
- WHEN el usuario intenta conectarlos
- THEN Studio rechaza la conexión y conserva el Canvas anterior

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

### Requirement: Organization secrets settings UI

Studio MUST offer a settings page to manage organization secrets: list names, create/update with a write-only value field, and delete. MUST NOT display stored secret values after save.

#### Scenario: User stores a secret name and value

- GIVEN an authenticated Studio user
- WHEN they add `GEMINI_API_KEY` with a value on the secrets page
- THEN Studio calls the control-plane upsert API
- AND subsequent list views show only the name

#### Scenario: Navigation to secrets settings

- GIVEN an authenticated user in Studio
- WHEN they open the secrets settings entry from the shell
- THEN Studio shows the secrets management page

### Requirement: Presets LLM OpenAI-compatible

El inspector LLM MUST ofrecer presets (OpenAI, Azure OpenAI, Ollama, OpenRouter, Groq, Custom) que rellenen `provider`, `baseUrl` (si aplica) y sugieran `apiKeyEnvVar`. MUST indicar que el endpoint debe ser compatible con OpenAI Chat Completions. Custom MUST permitir editar `provider` y `baseUrl` libremente.

#### Scenario: Preset OpenRouter rellena config

- GIVEN un nodo `llm` seleccionado
- WHEN el usuario elige el preset OpenRouter
- THEN `node.data` incluye `provider: openrouter`, `baseUrl` de OpenRouter y `apiKeyEnvVar: OPENROUTER_API_KEY`

#### Scenario: Preset Ollama rellena config

- GIVEN un nodo `llm` seleccionado
- WHEN el usuario elige el preset Ollama
- THEN `node.data` incluye `provider: ollama`, un `baseUrl` local tipico y una variable de API key sugerida

### Requirement: Guardado desde Studio

Studio MUST validar configs de nodos proveedor con `@bot-genesis/provider-contracts` en cliente antes o al guardar. MUST compilar y validar el Canvas antes de crear una versión. Tras éxito, SHALL seleccionar la versión devuelta y actualizar el estado guardado (Canvas + FlowIR). Config inválida MUST mostrarse y MUST NOT persistirse como versión válida en silencio.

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

### Requirement: Plugin nodes in palette

Studio MUST fetch `GET /plugins/catalog` when opening the bot editor and MUST
merge catalog items into the node registry used by the palette, canvas
diagnostics, and property panel.

Plugin entries MUST appear in the palette with their `label` (fallback: `type`).
Clicking MUST add a canvas node of that `type` with empty `data` by default.

#### Scenario: Palette shows Demo Echo

- GIVEN catalog returns `demo_echo` / label `Demo Echo`
- WHEN the editor loads
- THEN the palette includes a control to add `Demo Echo`
- AND adding it inserts a node with `type: "demo_echo"`

---

### Requirement: Generic plugin properties

For catalog/plugin node types without a core `configForm`, Studio MUST show a
minimal properties panel (at least type/label and optional JSON config editor)
instead of an empty panel with no identity.

#### Scenario: Plugin node selected

- GIVEN a selected canvas node whose type comes from the plugin catalog
- WHEN the properties panel renders
- THEN it shows the plugin label/type
- AND allows editing `data` as JSON (or leaves empty config valid)

---

### Requirement: Hosted playground limit is visible

Studio SHOULD surface that draft/run on the hosted runtime does not execute
plugin node types (execute remains standalone). A short note in playground or
manual is sufficient for this change.

#### Scenario: Docs or UI note exists

- GIVEN plugins are available in the palette
- WHEN the operator reads Studio help / manual section for plugins
- THEN hosted draft/run limitation is stated

### Requirement: HITL resume panel in playground

When the latest playground `RunResult.status` is `waiting`, Studio MUST show an
agent/resume panel that includes:

- read-only await reason and token (from `awaitExternal`)
- editable JSON for resume `variables` (default MUST clear the wait flag)
- optional ack text for `input.text`
- a Resume control that calls draft run with the **same** playground `sessionId`
  and the parsed `variables`

#### Scenario: Resume after waiting

- GIVEN playground result status is `waiting` with `awaitExternal.token`
- AND the operator sets variables including `"_awaitExternal": false`
- WHEN they activate Resume
- THEN Studio calls `POST .../draft/run` with that sessionId and variables
- AND displays the new RunResult

#### Scenario: Invalid resume JSON blocks submit

- GIVEN the variables textarea is not valid JSON object
- WHEN Resume is activated
- THEN Studio MUST NOT call the API
- AND MUST show a validation error

---

### Requirement: runDraft accepts variables

The Studio control-plane client `runDraft` MUST accept optional `variables`
(`Record<string, unknown>`) and include them in the request body when present.

#### Scenario: Client sends variables

- GIVEN `runDraft(botId, text, { sessionId, variables: { _awaitExternal: false } })`
- WHEN the request is sent
- THEN the JSON body includes `variables._awaitExternal === false`

### Requirement: HITL waiting queue in Studio

Studio MUST show a multi-session HITL queue for the current bot draft that
loads `GET /bots/:botId/draft/waiting-sessions`. Selecting an item MUST set the
playground `sessionId` to that session and allow Resume via the existing
draft/run path with operator-edited variables.

#### Scenario: Select waiting session then resume

- GIVEN the queue lists session `sess-A` with reason `human_review`
- WHEN the operator selects `sess-A` and activates Resume with
  `_awaitExternal: false`
- THEN `runDraft` is called with `sessionId: "sess-A"` and those variables
