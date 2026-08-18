# Export-Import Bundle Specification (Delta)

## ADDED Requirements

### Requirement: Manifest session round-trip

The export/import codec MUST accept an optional `session` object on
`manifest.json` matching the schema (`enabled`, optional `ttlSeconds`) and
MUST round-trip it through ZIP and directory forms without dropping fields.

#### Scenario: Deploy pack preserves session policy

- GIVEN a published version whose manifest has `session.enabled=true`
- WHEN the bundle or deploy pack is exported and re-parsed
- THEN `manifest.session.enabled` is still true
- AND `ttlSeconds` is preserved when present

#### Scenario: Invalid session object rejected

- GIVEN a manifest `session` with unknown properties or invalid types
- WHEN validate/parse runs
- THEN the codec MUST fail closed with a diagnostic (no silent strip)
