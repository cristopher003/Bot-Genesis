# Logic Control Nodes Specification

> **Superseded historical delta.** No se fusiona ni implementa; consultar
> `openspec/changes/state-and-branching/specs/state-and-branching/spec.md`.

## Purpose

Define nodos de control explícito para flujos ejecutables, sin introducir loops, subflujos ni implementación.

## Requirements

### Requirement: Decisión `if_else`

El sistema MUST definir `if_else` con una condición evaluable y exactamente las salidas declaradas `true` y `false`. La condición SHALL seleccionar una sola salida; ambas rutas MUST estar conectadas a un destino válido.

#### Scenario: Condición verdadera selecciona una ruta

- GIVEN un `if_else` válido con ambas rutas conectadas
- WHEN la condición produce `true`
- THEN sólo se activa la salida `true`
- AND la salida `false` no se ejecuta

#### Scenario: Ruta de decisión incompleta se rechaza

- GIVEN un `if_else` sin destino en una salida
- WHEN se valida el flujo
- THEN el flujo MUST ser rechazado con un diagnóstico del puerto

### Requirement: Actualización `set_variable` y espera `delay`

`set_variable` MUST declarar una actualización determinista de una variable de estado y MUST NOT depender de orden implícito entre ramas. `delay` MUST declarar una duración finita no negativa y SHALL suspender únicamente la ruta que lo alcanza.

#### Scenario: Variable se actualiza determinísticamente

- GIVEN un `set_variable` con una asignación válida
- WHEN se alcanza el nodo
- THEN el estado incluye la actualización declarada

#### Scenario: Delay inválido se rechaza

- GIVEN un `delay` con duración negativa o no finita
- WHEN se valida el flujo
- THEN el flujo MUST ser rechazado con diagnóstico de configuración

### Requirement: Enrutamiento `switch`

El sistema MUST definir `switch` con una clave evaluable, rutas etiquetadas únicas y una ruta `default` conectada. SHALL seleccionar como máximo una ruta: la etiqueta coincidente o `default`.

#### Scenario: Coincidencia selecciona una ruta etiquetada

- GIVEN un `switch` válido con etiqueta `premium`
- WHEN la clave evaluada es `premium`
- THEN sólo se activa la ruta `premium`

#### Scenario: Clave desconocida usa default

- GIVEN un `switch` válido sin etiqueta para la clave evaluada
- WHEN se evalúa la clave
- THEN sólo se activa la ruta `default`

### Requirement: Unión `merge` como barrera explícita

`merge` MUST declarar las entradas esperadas y una política de unión `barrier`; SHALL avanzar sólo tras recibir cada entrada esperada una vez para la misma ejecución. MUST NOT inferir cardinalidad ni sincronización desde aristas genéricas.

#### Scenario: Barrera completa habilita continuación

- GIVEN un `merge` que espera dos entradas declaradas
- WHEN ambas rutas llegan al merge para la misma ejecución
- THEN se habilita exactamente una continuación aguas abajo

#### Scenario: Barrera incompleta no continúa

- GIVEN un `merge` que espera dos entradas declaradas
- WHEN llega sólo una entrada
- THEN el merge MUST NOT activar su salida

