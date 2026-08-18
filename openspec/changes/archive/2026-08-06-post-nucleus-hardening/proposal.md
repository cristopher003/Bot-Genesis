# Proposal: post-nucleus-hardening

## Intent

Cerrar el ciclo del núcleo comercial (backlog 1–11): alinear docs/visión,
archivar changes verificados, y fijar el **backlog post-núcleo ordenado**
(13+) para no improvisar el siguiente trabajo.

## Scope

### In Scope

- Actualizar `product-vision.md` y `roadmap-beta-estable.md` (estado real + backlog 12+)
- Archivar changes 6–11 con verify PASS (merge de deltas donde existan)
- Confirmar segundo dominio de ejemplo en docs (`multi-turn-menu` = FAQ/soporte)
- Correr suites clave de regresión (smoke selectivo)
- verify-report de este change

### Out of Scope

- Features nuevas (palette, Ed25519, HITL UI, dashboards)
- Conectar APIs Talent reales (trabajo de cliente)
- Commits/PRs (salvo que el usuario lo pida)

## Capabilities

### Modified Capabilities

- Documentación de producto / roadmap (fuente de verdad de prioridades)

## Success Criteria

- [x] Visión y roadmap reflejan 1–11 DONE y el orden 13+
- [x] Changes 6–11 en `openspec/changes/archive/`
- [x] Suites clave verdes
