# Design: release-train

## Technical Approach

Tag-driven GitHub Actions release for standalone-runtime only. Document
manual bot promotion. SBOM via anchore/syft-action (or docker run syft).

## Architecture Decisions

### Decision: VERSION file as image tag source

**Choice**: Root `VERSION` = `X.Y.Z` without `v`; tags are `vX.Y.Z`.
**Rationale**: Matches deploy pack `0.1.0` default; simple.

### Decision: GHCR package bot-genesis/standalone-runtime

**Choice**: Keep existing image name from export-import.
**Rationale**: Zero change to compose generator.

### Decision: No cosign in MVP

**Choice**: SBOM only.
**Rationale**: Roadmap “unless cheap”; signing can follow.

### Decision: workflow_dispatch + tags

**Choice**: Support both for dry-runs and formal cuts.
**Rationale**: Operators can test publish without tagging.

## Workflow sketch

```mermaid
flowchart LR
  tag[tag vX.Y.Z] --> build[docker build]
  build --> push[push GHCR]
  push --> sbom[syft SBOM]
  sbom --> rel[GitHub Release + notes]
```

## File Changes

| Path | Change |
|------|--------|
| `VERSION` | new |
| `CHANGELOG.md` | new |
| `.github/workflows/release.yml` | new |
| `docs/runbooks/release-and-promotion.md` | new |
| `docs/runbooks/standalone-deploy.md` | update |
| `docs/roadmap-beta-estable.md` | #17 slice DONE |
| `scripts/check-version.sh` | optional sanity |

## Test / verify

- `bash scripts/check-version.sh` (VERSION format)
- Workflow YAML validates (actionlint if available) / dry review
- Document manual: first real publish needs `GITHUB_TOKEN` + package perms
