# Delta for Control Plane CRUD

## ADDED Requirements

### Requirement: Bot draft routes org-scoped

The control plane MUST expose draft routes under `/bots/:botId/draft` for authenticated
organization members: get, upsert, run, and publish. These routes MUST enforce the same
organization isolation as Bot and BotVersion routes. Draft routes MUST NOT mutate existing
`BotVersion` rows except via explicit publish creating a new version.

#### Scenario: Draft upsert validates canvas

- GIVEN a valid JWT for the bot organization
- WHEN `PUT /bots/:botId/draft` receives a valid canvas
- THEN the draft is stored or updated
- AND invalid canvas or node config returns `400`

#### Scenario: Draft run does not mutate BotVersion

- GIVEN an existing BotVersion
- WHEN `POST /bots/:botId/draft/run` succeeds
- THEN no BotVersion row is created or updated

#### Scenario: Cross-org draft access denied

- GIVEN a bot belonging to another organization
- WHEN a caller attempts any draft route
- THEN the API responds `404`

#### Scenario: Draft publish creates new version

- GIVEN a valid stored draft
- WHEN `POST /bots/:botId/draft/publish` succeeds
- THEN a new BotVersion is created via server-assigned SemVer
- AND prior versions remain unchanged
