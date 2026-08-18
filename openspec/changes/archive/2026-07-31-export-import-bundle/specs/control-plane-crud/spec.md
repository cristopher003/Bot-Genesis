# Delta for Control Plane CRUD

## MODIFIED Requirements

### Requirement: Per-Entity Verb Set

The system MUST expose exactly these verbs per entity and MUST NOT expose any other verb for that entity:

| Entity | Verbs |
|---|---|
| Organization | get, update |
| Project | list, get, create, update, delete |
| Bot | list, get, create, update, delete |
| BotVersion | list, get, create |

Additionally, `BotVersion` exposes `POST /bots/:botId/versions/:version/run`, an authenticated export route for an owned version, and an authenticated import route that targets an owned bot. Export MUST return a validated bundle; import MUST validate it, create a new server-versioned BotVersion, and MUST NOT mutate existing rows. These routes MUST enforce JWT authentication and organization isolation.
(Previously: BotVersion exposed only the run non-CRUD action route.)

#### Scenario: BotVersion has no update or delete route

- GIVEN an authenticated user with a valid token
- WHEN they send `PATCH` or `DELETE` to a BotVersion resource path
- THEN the API returns a not-found/method-not-allowed response
- AND no BotVersion row is modified or removed

#### Scenario: Organization has no list or delete route

- GIVEN an authenticated user with a valid token
- WHEN they send `GET` to a list-style Organization collection path, or `DELETE` to an Organization resource
- THEN the API returns a not-found/method-not-allowed response

#### Scenario: Full CRUD on Project and Bot

- GIVEN an authenticated user with a valid token
- WHEN they issue list, get, create, update, delete against Project or Bot
- THEN each operation succeeds against org-scoped/project-scoped resources they own

#### Scenario: Run proxy route does not mutate BotVersion

- GIVEN a BotVersion exists and `POST /bots/:botId/versions/:version/run` succeeds
- WHEN the same BotVersion row is re-read afterward
- THEN its stored `canvas`, `flow_ir`, and `version` are byte-identical to before the call

#### Scenario: Run proxy enforces org-scoped tenant isolation

- GIVEN a BotVersion belonging to another organization
- WHEN a caller from a different organization invokes the run route
- THEN the API responds `404`

#### Scenario: Run proxy requires authentication

- GIVEN no bearer token is supplied
- WHEN the run route is called
- THEN the API responds `401`

#### Scenario: Export is authorized and secret-free

- GIVEN an owned BotVersion and a valid bearer token
- WHEN the caller requests its export
- THEN the API returns a validated bundle with no secret values

#### Scenario: Cross-organization export is hidden

- GIVEN a BotVersion belonging to another organization
- WHEN the caller requests its export
- THEN the API responds `404`

#### Scenario: Import creates an immutable new version

- GIVEN an owned bot and a valid, equivalent bundle
- WHEN the caller imports it
- THEN the API persists a new server-assigned BotVersion
- AND existing versions remain unchanged

#### Scenario: Invalid import is not persisted

- GIVEN a bundle with a secret, unsupported schema, or divergent FlowIR
- WHEN the caller imports it
- THEN the API responds `400` with validation diagnostics
- AND no BotVersion row is inserted
