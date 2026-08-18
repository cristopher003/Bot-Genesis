# Proposal: release-train

## Intent

Primer slice de **Épica 8**: versionado formal del runtime standalone, publicación
de imagen a GHCR, SBOM en GitHub Release, y runbook de promoción de bots
exportados — cerrando el hueco de que el deploy pack ya referencia una imagen
que el CI no publica.

## Scope

### In Scope

- `VERSION` (semver) + `CHANGELOG.md` (Keep a Changelog)
- Convención documentada: bump → changelog → tag `vX.Y.Z` → release
- Workflow `.github/workflows/release.yml` (on `v*` tags / workflow_dispatch):
  - build `apps/standalone-runtime/Dockerfile`
  - push `ghcr.io/bot-genesis/standalone-runtime:X.Y.Z` (+ `sha-<short>`)
  - generar SBOM CycloneDX (syft) y adjuntar al GitHub Release
  - notas desde CHANGELOG
- Runbook `docs/runbooks/release-and-promotion.md` (dev→staging→prod manual)
- Actualizar `standalone-deploy.md` + roadmap #17 slice
- Script helper opcional `scripts/release-notes.sh` / check VERSION

### Out of Scope

- Publish npm de packages
- Imágenes CP/Studio
- Multi-env / promote API en Control Plane
- Cosign / Sigstore
- Rollback automatizado
- Épica 7 (OTel enterprise)

## Capabilities

### New Capabilities

- `release-train`: versionado, publish de imagen standalone, SBOM, promoción documentada

### Modified Capabilities

- `standalone-deployable-app`: imagen referenciada MUST poder publicarse vía release workflow

## Approach

Tag-driven release. `VERSION` es la fuente de verdad del tag de imagen que el
deploy pack ya usa (`runtime.minVersion` / compose image tag).

## Rollback

Deshabilitar workflow; deployments siguen con build local documentado.

## Success Criteria

- [x] VERSION + CHANGELOG presentes
- [x] release.yml construye/publica (o dry-run documentado si falta GHCR)
- [x] SBOM adjunto en Release
- [x] Runbook promoción + roadmap actualizado
