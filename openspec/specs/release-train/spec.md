# Spec: release-train

## Purpose

Defines how Bot Genesis cuts a versioned release of the standalone runtime
image, attaches an SBOM, and how operators promote exported bots across
environments without a Control Plane multi-env product.

## Requirements

### Requirement: Version source of truth

The repository MUST contain a root `VERSION` file with a SemVer value
(e.g. `0.1.0`) that identifies the standalone runtime release.

`CHANGELOG.md` MUST follow Keep a Changelog with at least `[Unreleased]` and
an entry for the current `VERSION` when a release is cut.

#### Scenario: VERSION readable

- GIVEN a clean checkout
- WHEN an operator reads `VERSION`
- THEN it contains a single SemVer line

---

### Requirement: Tag-triggered image release

On a git tag matching `vX.Y.Z` (or an explicit workflow_dispatch with version
input), CI MUST:

1. Build `apps/standalone-runtime/Dockerfile` with context = monorepo root
2. Push `ghcr.io/bot-genesis/standalone-runtime:X.Y.Z`
3. Push a secondary tag `sha-<shortsha>` (or include sha in labels)
4. Create a GitHub Release for the tag

Permissions MUST include `packages: write` and `contents: write`.

#### Scenario: Tag v0.1.0 triggers publish

- GIVEN tag `v0.1.0` matching `VERSION`
- WHEN the release workflow runs with GHCR credentials
- THEN image `ghcr.io/bot-genesis/standalone-runtime:0.1.0` is pushed
- AND a GitHub Release exists for `v0.1.0`

---

### Requirement: SBOM artifact

The release workflow MUST generate a CycloneDX JSON SBOM for the published
standalone image (e.g. via syft) and MUST attach it to the GitHub Release.

#### Scenario: SBOM attached

- GIVEN a successful image build in the release workflow
- WHEN the Release is created
- THEN an SBOM `.cdx.json` (or equivalent) is attached

---

### Requirement: Promotion runbook

Documentation MUST describe a manual promotion path for exported bots:

- **dev**: local image build or `:sha-…` / pre-release tag
- **staging**: deploy pack + published `:X.Y.Z` + immutable `BotVersion`
- **prod**: same image tag + same bundle; rollback = previous tag / previous BotVersion

#### Scenario: Operator can follow promotion without CP environments

- GIVEN only Studio + standalone deploy pack
- WHEN following `docs/runbooks/release-and-promotion.md`
- THEN they can promote without a Control Plane environment API
