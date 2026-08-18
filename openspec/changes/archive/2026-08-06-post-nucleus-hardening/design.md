# Design: post-nucleus-hardening

## Approach

Sin código de producto. Trabajo de cierre:

1. Docs: visión + roadmap backlog post-núcleo.
2. Archive: mover `commercial-sessions` … `node-plugins` a
   `openspec/changes/archive/2026-08-06-{name}/`.
3. Merge specs nuevas (`node-plugins`, deltas `await-external` si aplican)
   a `openspec/specs/`.
4. Regresión: vitest/pytest de paquetes tocados en 6–11.

## Archive list (6–11)

- commercial-sessions
- http-tools-robust
- playground-attachments
- await-external
- export-observability
- node-plugins

## Post-núcleo orden (propuesto en roadmap)

13 studio-plugin-palette → 14 plugin-ed25519 → 15 hitl-agent-console →
16 epic-7 → 17 epic-8
