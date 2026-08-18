# Changelog

All notable changes to the Bot Genesis **standalone runtime release** (image
`ghcr.io/bot-genesis/standalone-runtime`) are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

The SemVer in the root [`VERSION`](./VERSION) file is the source of truth for
image tags (`vX.Y.Z` git tag → `:X.Y.Z` image).

## [Unreleased]

### Added

- Release train workflow (GHCR publish + CycloneDX SBOM)
- Runbook for manual bot promotion across environments

## [0.1.0] - 2026-08-06

### Added

- Standalone runtime image baseline (`bot-genesis-run serve`, API, webchat, WhatsApp)
- Deploy pack export referencing `ghcr.io/bot-genesis/standalone-runtime:0.1.0`
- `/ready` health and optional OTEL export

[Unreleased]: https://github.com/bot-genesis/Bot-Genesis/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/bot-genesis/Bot-Genesis/releases/tag/v0.1.0
