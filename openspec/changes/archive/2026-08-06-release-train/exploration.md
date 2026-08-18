# Exploration: epic-8-release-train

## Exploration: release-train

### Current State

Épica 8 solo en backlog. CI lint/test; deploy pack apunta a
`ghcr.io/bot-genesis/standalone-runtime:X.Y.Z` pero **no hay publish**.
Sin VERSION/CHANGELOG/SBOM/workflow de release.

### Affected Areas

- `VERSION`, `CHANGELOG.md`, `.github/workflows/release.yml`
- `docs/runbooks/` (release + promoción)
- roadmap/manual
- opcional script smoke imagen

### Approaches

1. **Release imagen standalone + SBOM + runbook** — Effort Med, cierra hueco GHCR.
2. Solo docs/VERSION — bajo valor.
3. Multi-env en CP — demasiado grande.

### Recommendation

MVP change `release-train`: VERSION + CHANGELOG + workflow tag→GHCR+SBOM +
runbook promoción bots exportados.

### Risks

Permisos GHCR; desalineación VERSION↔minVersion del manifest.

### Ready for Proposal

Yes.
