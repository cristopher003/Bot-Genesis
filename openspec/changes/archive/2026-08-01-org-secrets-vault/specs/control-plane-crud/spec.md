# Delta for Control Plane CRUD

## ADDED Requirements

### Requirement: Organization secrets CRUD

Control-plane MUST expose org-scoped routes under `/organizations/me/secrets`:
- `GET` lists `{ id, name, updatedAt }` only (never values)
- `PUT /:name` upserts a write-only `{ value }`
- `DELETE /:name` removes the secret

Names MUST match `^[A-Z_][A-Z0-9_]*$`. Values MUST be encrypted at rest with `SECRETS_MASTER_KEY`.

#### Scenario: List never returns values

- GIVEN an org with a stored secret
- WHEN `GET /organizations/me/secrets` is called with a valid JWT
- THEN the response includes the secret name
- AND MUST NOT include the plaintext value or ciphertext

#### Scenario: Playground run attaches decrypted overlay

- GIVEN org secrets stored for names used by a bot version
- WHEN `POST /bots/:botId/versions/:version/run` is called
- THEN the control-plane includes a `secretOverlay` map when proxying to runtime
- AND Studio's request body itself carries no secret values
