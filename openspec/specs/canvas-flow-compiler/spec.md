# Canvas Flow Compiler Specification

## Purpose

Define la transformación compartida, determinista y validable del Canvas visual al FlowIR ejecutable.

## Requirements

### Requirement: Compilación determinista Canvas a FlowIR

El sistema MUST transformar un Canvas válido en un FlowIR válido sin consultar estado externo. Para un mismo Canvas, versión de esquema y registro de nodos, el compilador SHALL producir el mismo FlowIR.

#### Scenario: Canvas lineal compila

- GIVEN un Canvas `chat_input -> llm -> chat_output` válido
- WHEN Studio o la API de validación lo compila
- THEN se obtiene un FlowIR válido con los tres nodos y dos enlaces equivalentes

#### Scenario: Recompilación estable

- GIVEN el mismo Canvas y registro de nodos
- WHEN se compila dos veces
- THEN ambos FlowIR son estructuralmente idénticos

### Requirement: Mapeo de nodos y conexiones admitidos

El compilador MUST admitir exactamente `chat_input`, `llm`, `http_tool`, `stt`, `tts` y `chat_output`, preservando identificadores, configuración y conexiones mediante sus puertos declarados. MUST NOT emitir tipos, puertos o enlaces no declarados.

#### Scenario: Los seis nodos se mapean

- GIVEN un Canvas que contiene una instancia válida de cada nodo base
- WHEN se compila
- THEN cada nodo FlowIR conserva su id, tipo y configuración correspondiente

#### Scenario: Puerto incompatible se rechaza

- GIVEN un enlace entre puertos incompatibles o inexistentes
- WHEN se solicita la compilación
- THEN el compilador informa un error de validación sin devolver FlowIR

### Requirement: Validación previa a persistencia

El sistema MUST validar el Canvas de entrada y el FlowIR compilado antes de permitir que se persista una versión. Ante cualquier error, SHALL devolver diagnósticos asociables al nodo o enlace y MUST NOT producir una solicitud de guardado.

#### Scenario: Canvas inválido bloquea guardado

- GIVEN un Canvas que falla la validación de esquema
- WHEN el usuario intenta guardar
- THEN Studio muestra el diagnóstico y no llama a la creación de versión

#### Scenario: FlowIR compilado inválido bloquea guardado

- GIVEN un Canvas válido cuyo FlowIR resultante falla su validación
- WHEN el usuario intenta guardar
- THEN no se crea ninguna BotVersion
