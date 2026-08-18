# Delta for Domain Model

## ADDED Requirements

### Requirement: Organization secrets store

The system MUST persist organization-scoped secrets in `organization_secrets` with `organization_id`, unique `name` per org, ciphertext, and timestamps. Secret values MUST NOT be stored in plaintext.

#### Scenario: Secret row is org-scoped

- GIVEN an organization A and organization B
- WHEN a secret named `GEMINI_API_KEY` is stored for A
- THEN B MUST NOT be able to read or overwrite that row via org-scoped APIs
