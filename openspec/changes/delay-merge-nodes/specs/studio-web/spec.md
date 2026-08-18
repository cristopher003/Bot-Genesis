# Studio Web Specification (Delta)

## ADDED Requirements

### Requirement: Delay fork merge in palette

Studio MUST expose `delay`, `fork`, and `merge` with inspector forms and MUST
bump canvas `schemaVersion` to `2026-02` when any is added.

#### Scenario: Seed defaults

- GIVEN empty canvas
- WHEN user adds Delay
- THEN `data.durationMs` is a positive default
