# Spec delta: standalone-deployable-app

## ADDED Requirements

### Requirement: Published image for deploy packs

The standalone runtime image referenced by generated deploy packs
(`ghcr.io/bot-genesis/standalone-runtime:<version>`) MUST be producible by the
repository release workflow from `VERSION` / tag `vX.Y.Z`.

Local `docker build` remains a valid fallback when the registry image is
unavailable.

#### Scenario: Deploy docs mention both paths

- GIVEN `docs/runbooks/standalone-deploy.md`
- WHEN an operator reads the start section
- THEN both registry pull (after release) and local build are documented
