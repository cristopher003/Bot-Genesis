# Delta for Canvas Flow Compiler

> **Superseded historical delta.** El delta normativo está en
> `openspec/changes/state-and-branching/specs/canvas-flow-compiler/spec.md`.

## ADDED Requirements

### Requirement: Compilación de control explícito y FlowIR versionado

El compilador MUST admitir los tipos `if_else`, `set_variable`, `delay`, `switch` y `merge` mediante una revisión aditiva y versionada de FlowIR. SHALL representar selección de ruta y metadatos de unión explícitamente, sin reinterpretar aristas ordinarias. Los FlowIR de revisiones previas MUST continuar siendo legibles; el sistema MUST NOT convertirlos automáticamente.

#### Scenario: Flujo de control produce revisión nueva

- GIVEN un Canvas válido que contiene `if_else` y `merge`
- WHEN se compila
- THEN el FlowIR emitido identifica una revisión compatible con control explícito
- AND conserva las rutas y entradas de barrera declaradas

#### Scenario: FlowIR legado permanece sin conversión

- GIVEN un FlowIR de una revisión anterior válido
- WHEN se carga para lectura
- THEN se conserva su revisión y contenido originales

### Requirement: Validación de topologías de control

Antes de compilar o persistir, el sistema MUST rechazar fan-out o joins implícitos, rutas seleccionables sin destino, `switch` sin `default`, etiquetas duplicadas y `merge` sin entradas esperadas o política `barrier`. SHALL emitir diagnósticos asociables al nodo, puerto o enlace responsable y MUST NOT devolver FlowIR persistible.

#### Scenario: Fan-out ordinario ambiguo se rechaza

- GIVEN un puerto ordinario conectado a más de un destino seleccionable
- WHEN se valida el Canvas
- THEN el compilador MUST rechazarlo con un diagnóstico del puerto

#### Scenario: Merge sin barrera se rechaza

- GIVEN un `merge` sin entradas esperadas o sin política `barrier`
- WHEN se valida el Canvas
- THEN no se genera ni persiste FlowIR

