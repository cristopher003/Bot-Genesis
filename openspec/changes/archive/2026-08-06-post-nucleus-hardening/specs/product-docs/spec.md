# Spec: post-nucleus-hardening

## ADDED Requirements

### Requirement: Post-nucleus backlog is ordered

El roadmap MUST listar prioridades post 1–11 en orden de ejecución, empezando
por endurecimiento y siguiendo con DX de plugins, firma asimétrica, HITL UI
y épicas 7/8.

#### Scenario: Reader finds next work

- GIVEN el backlog 1–11 marcado DONE
- WHEN un autor abre `docs/roadmap-beta-estable.md`
- THEN ve la sección de backlog post-núcleo con el siguiente change a ejecutar
