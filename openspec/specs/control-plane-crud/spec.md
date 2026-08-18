# Control Plane CRUD Specification

## Purpose

Defines the REST surface over the domain model: exact verbs per entity, pagination contract, JSONB flow-schema validation at write time, and error semantics.

## Requirements

### Requirement: Per-Entity Verb Set

The system MUST expose exactly these verbs per entity and MUST NOT expose any other verb for that entity:

| Entity | Verbs |
|---|---|
| Organization | get, update |
| Project | list, get, create, update, delete |
| Bot | list, get, create, update, delete |
| BotVersion | list, get, create |

Additionally, `BotVersion` exposes `POST /bots/:botId/versions/:version/run`, an authenticated export route for an owned version, and an authenticated import route that targets an owned bot. Export MUST return a validated bundle; import MUST validate it, create a new server-versioned BotVersion, and MUST NOT mutate existing rows. These routes MUST enforce JWT authentication and organization isolation. The run route MUST NOT write, update, or delete any BotVersion row — `BotVersion` remains immutable per the verb table above.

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

#### Scenario: Run proxy maps runtime-api unavailability to 502, never 500

- GIVEN `runtime-api` is unreachable (connection refused or timeout)
- WHEN `POST /bots/:botId/versions/:version/run` is called for a version the caller owns
- THEN the API responds `502`
- AND the API never responds `500` for this failure mode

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

### Requirement: Paginated List Responses

List endpoints MUST accept `PageRequest` and MUST return `PageResult<T>` from `@bot-genesis/shared-types`.

#### Scenario: List returns PageResult shape

- GIVEN 3 Projects exist for the caller's organization
- WHEN the caller requests the Project list endpoint with a `PageRequest`
- THEN the response body matches `PageResult<Project>` (items, total, page metadata)

### Requirement: JSONB Flow-Schema Validation at Write Time

Creating a BotVersion MUST validate `canvas` and `flow_ir` using `validateCanvas`/`validateFlowIr` from `@bot-genesis/flow-schema` before persisting. Invalid payloads MUST be rejected with `400` and MUST NOT be persisted. Additionally, after `validateFlowIr` passes, every `FlowNode` MUST be matched by `type` to its provider-contracts validator (`validateLlmProviderConfig`/`validateSttProviderConfig`/`validateTtsProviderConfig`/`validateHttpToolProviderConfig`) and that config MUST validate before persisting. Node types with no `configContract` (`chat_input`, `chat_output`) MUST be skipped. An unrecognized `FlowNode.type` MUST also be rejected before persist. For a valid creation, the API MUST atomically assign the next patch SemVer for that bot and persist the version; it MUST NOT trust a client-proposed version.

#### Scenario: Invalid canvas is rejected and not persisted

- GIVEN a `POST /bots/:id/versions` request with a `canvas` that fails `validateCanvas`
- WHEN the request is processed
- THEN the API responds `400`
- AND no BotVersion row is inserted for that request

#### Scenario: Valid canvas and flow_ir persist successfully

- GIVEN a `POST /bots/:id/versions` request with `canvas` and `flow_ir` that pass validation
- WHEN the request is processed
- THEN a new BotVersion row is persisted with server-assigned `version` and `schema_version`

#### Scenario: Malformed llm node config is rejected before persist

- GIVEN a `flow_ir` containing an `llm` node whose `config` fails `validateLlmProviderConfig`
- WHEN `POST /bots/:id/versions` is processed
- THEN the API responds `400` naming the offending `node.id` via `toValidationErrorBody`
- AND re-reading the version list shows no new row was persisted

#### Scenario: Malformed stt/tts/http_tool node config is rejected before persist

- GIVEN a `flow_ir` containing an `stt`, `tts`, or `http_tool` node whose `config` fails its respective provider-contracts validator
- WHEN `POST /bots/:id/versions` is processed
- THEN the API responds `400` naming the offending `node.id`
- AND nothing is persisted

#### Scenario: chat_input/chat_output nodes skip config validation

- GIVEN a `flow_ir` where all `chat_input`/`chat_output` nodes have empty or arbitrary `config`
- WHEN `POST /bots/:id/versions` is processed
- THEN no provider-config validator is invoked for those nodes
- AND persistence proceeds if all other checks pass

#### Scenario: Unknown node type is rejected before persist

- GIVEN a `flow_ir` containing a `FlowNode.type` not among the known 6 kinds
- WHEN `POST /bots/:id/versions` is processed
- THEN the API responds `400`
- AND nothing is persisted

#### Scenario: Consecutive saves receive the next patch

- GIVEN the latest version for a bot is `1.2.3`
- WHEN a valid creation is accepted
- THEN the persisted version is `1.2.4`

#### Scenario: Concurrent saves do not collide

- GIVEN two valid version-creation requests for the same bot arrive concurrently
- WHEN both complete successfully
- THEN they persist distinct consecutive patch versions
- AND no request overwrites an existing version or fails due to a version collision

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

### Requirement: CORS Contract for Studio

The control-plane API MUST allow cross-origin requests only from configured Studio web origins. For an allowed origin, it MUST support preflight and the `Authorization` and `Content-Type` request headers required by authenticated Studio calls; it MUST NOT grant those headers or credentials to an unconfigured origin.

#### Scenario: Configured Studio origin can call API

- GIVEN the Studio origin is configured and sends a bearer-authenticated request
- WHEN the browser performs the CORS preflight and request
- THEN the API returns CORS headers permitting that origin and required headers

#### Scenario: Unconfigured origin is not authorized

- GIVEN a browser request from an origin absent from the configured allowlist
- WHEN it performs a CORS preflight or API request
- THEN the response does not authorize that origin for authenticated API access

### Requirement: Consistent Error Semantics

The system MUST return `401` for missing/invalid authentication, `400` for validation failures, and `404` for resources not found or not owned by the caller's organization.

#### Scenario: Unauthenticated request rejected

- GIVEN no bearer token is supplied
- WHEN a request hits any non-public CRUD endpoint
- THEN the API responds `401`

### Requirement: Shared registry includes plugins

`BotDraftsService.validateAndCompile` and `BotVersionsService` compile paths
MUST use a node registry built from `BASE_NODE_DEFINITIONS` plus the current
plugin catalog (same loader as `GET /plugins/catalog`).

#### Scenario: Publish with plugin node

- GIVEN catalog contains `demo_echo`
- WHEN a draft containing `demo_echo` is published
- THEN FlowIR is produced with that node type
- AND publish does not fail solely due to unknown type

---

### Requirement: NODE_CONFIG_VALIDATORS parity with base definitions

`NODE_CONFIG_VALIDATORS` MUST include exactly one entry per
`BASE_NODE_DEFINITIONS` type (`null` when no provider contract).

Catalog plugin types MUST be accepted by `findNodeConfigViolation` as
known-without-contract (skip), without adding them permanently to the base map.

#### Scenario: Core control nodes are known

- GIVEN a FlowIR node of type `text_response` (or `delay`, `await_external`, …)
- WHEN `findNodeConfigViolation` runs
- THEN it does not report unknown type

#### Scenario: Catalog type is known when provided

- GIVEN `extraKnownTypes` includes `demo_echo`
- WHEN `findNodeConfigViolation` sees a `demo_echo` node
- THEN no unknown-type violation

### Requirement: Run request variables are JSON

`RunBotVersionDto.variables` (used by draft/run and version/run) MUST accept a
JSON object whose values are not limited to strings (booleans/objects/arrays
allowed), matching `run-request.schema.json`. Deep validation remains Ajv on
the assembled `RunRequest`.

#### Scenario: Boolean resume flag accepted by DTO

- GIVEN a draft/run body with `variables: { "_awaitExternal": false, "externalResult": "ok" }`
- WHEN the request is validated by Nest + Ajv
- THEN it is not rejected solely because values are non-string

### Requirement: Draft waiting-sessions proxy

Control Plane MUST expose `GET /bots/:botId/draft/waiting-sessions` for an
authenticated org member with access to the bot. It MUST query runtime-api with
`scopeKey` equal to `{botId}:0.0.0` (draft run scope) and return
`{ "items": WaitingSession[] }`. Upstream failures MUST map to 502.

#### Scenario: Proxy forwards draft scope

- GIVEN botId `bot-1` and runtime returns one waiting item
- WHEN GET `/bots/bot-1/draft/waiting-sessions` is called with a valid token
- THEN the control plane returns that item and used scopeKey `bot-1:0.0.0`
