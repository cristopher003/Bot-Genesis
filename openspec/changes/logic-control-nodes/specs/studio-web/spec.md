# Delta for Studio Web

> **Superseded historical delta.** El delta normativo está en
> `openspec/changes/state-and-branching/specs/studio-web/spec.md`.

## ADDED Requirements

### Requirement: Edición de control y diagnóstico visible

Studio MUST permitir representar los cinco tipos de nodo de control y sus configuraciones declaradas por el registro de nodos. SHALL mostrar los puertos de ruta, las entradas de `merge` y los diagnósticos de validación asociados sin intentar corregir topologías ambiguas automáticamente.

#### Scenario: Configuración de switch muestra default

- GIVEN un `switch` seleccionado en el Canvas
- WHEN Studio presenta su configuración
- THEN muestra rutas etiquetadas y una ruta `default` obligatoria

#### Scenario: Diagnóstico bloquea guardado

- GIVEN un flujo con un `merge` sin entradas esperadas
- WHEN el usuario intenta guardarlo
- THEN Studio muestra el diagnóstico asociado al nodo
- AND no solicita persistir una versión

