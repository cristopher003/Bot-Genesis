# Delta for Flow Execution

> **Superseded historical delta.** El delta normativo está en
> `openspec/changes/state-and-branching/specs/flow-execution/spec.md`.

## ADDED Requirements

### Requirement: Traducción de control FlowIR a LangGraph

Para FlowIR con control explícito válido, `flow_executor` MUST traducir cada nodo a un nodo de `StateGraph`. SHALL usar aristas condicionales equivalentes a `add_conditional_edges` para `if_else` y `switch`; las aristas ordinarias MUST NOT seleccionar rutas. LangGraph MUST seguir siendo un detalle interno.

#### Scenario: If_else crea enrutamiento condicional

- GIVEN un FlowIR válido con `if_else` y rutas `true` y `false`
- WHEN se compila para ejecución
- THEN la ruta activada coincide exclusivamente con el resultado de condición

#### Scenario: Switch sin coincidencia usa default

- GIVEN un FlowIR válido con `switch` y ruta `default`
- WHEN la clave no coincide con ninguna etiqueta
- THEN se ejecuta sólo la ruta `default`

### Requirement: Estado determinista y barreras de ejecución

El ejecutor MUST aplicar actualizaciones de `set_variable` mediante el contrato de estado y reducers declarados, y MUST suspender `delay` sin bloquear rutas independientes. Un `merge` SHALL completar sólo cuando su barrera reciba todas las entradas declaradas de la misma ejecución; entradas duplicadas MUST NOT producir continuaciones adicionales.

#### Scenario: Ramas sincronizan una sola continuación

- GIVEN un merge con dos entradas esperadas y rutas concurrentes
- WHEN ambas entradas llegan una vez para la misma ejecución
- THEN la continuación se ejecuta exactamente una vez

#### Scenario: Duplicado no libera nuevamente la barrera

- GIVEN un merge cuya barrera ya se completó
- WHEN llega de nuevo una entrada previamente recibida
- THEN no se ejecuta una continuación adicional

