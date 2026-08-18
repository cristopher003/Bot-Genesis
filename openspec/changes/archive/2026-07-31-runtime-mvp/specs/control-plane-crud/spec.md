# Delta for Control Plane CRUD

Reference: existing spec at `openspec/specs/control-plane-crud/spec.md`. Both MODIFIED requirements below are copied in FULL from that file, then extended.

## MODIFIED Requirements

### Requirement: JSONB Flow-Schema Validation at Write Time

Creating a BotVersion MUST validate `canvas` and `flow_ir` using `validateCanvas`/`validateFlowIr` from `@bot-genesis/flow-schema` before persisting. Invalid payloads MUST be rejected with `400` and MUST NOT be persisted. Additionally, after `validateFlowIr` passes, every `FlowNode` MUST be matched by `type` to its provider-contracts validator (`validateLlmProviderConfig`/`validateSttProviderConfig`/`validateTtsProviderConfig`/`validateHttpToolProviderConfig`) and that config MUST validate before persisting. Node types with no `configContract` (`chat_input`, `chat_output`) MUST be skipped. An unrecognized `FlowNode.type` MUST also be rejected before persist.

(Previously: only validated `canvas`/`flow_ir` shape as a whole; did not validate individual `FlowNode.config` against provider-contracts schemas by node type.)

#### Scenario: Invalid canvas is rejected and not persisted

- GIVEN a `POST /bots/:id/versions` request with a `canvas` that fails `validateCanvas`
- WHEN the request is processed
- THEN the API responds `400`
- AND no BotVersion row is inserted for that request

#### Scenario: Valid canvas and flow_ir persist successfully

- GIVEN a `POST /bots/:id/versions` request with `canvas` and `flow_ir` that pass validation
- WHEN the request is processed
- THEN a new BotVersion row is persisted with the given `version` and `schema_version`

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

### Requirement: Per-Entity Verb Set

The system MUST expose exactly these verbs per entity and MUST NOT expose any other verb for that entity:

| Entity | Verbs |
|---|---|
| Organization | get, update |
| Project | list, get, create, update, delete |
| Bot | list, get, create, update, delete |
| BotVersion | list, get, create |

Additionally, `BotVersion` exposes exactly one non-CRUD action route, `POST /bots/:botId/versions/:version/run`, which proxies to `runtime-api`. This route MUST NOT write, update, or delete any BotVersion row — `BotVersion` remains immutable per the verb table above.

(Previously: verb table only, no action routes existed for BotVersion.)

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

- GIVEN a BotVersion exists and `POST /bots/:botId/versions/:version/run` is called successfully
- WHEN the same BotVersion row is re-read afterward
- THEN its stored `canvas`, `flow_ir`, and `version` are byte-identical to before the call

#### Scenario: Run proxy enforces org-scoped tenant isolation

- GIVEN a BotVersion belonging to another organization
- WHEN the caller's token's `organizationId` does not own that BotVersion and they call the run route for it
- THEN the API responds `404`

#### Scenario: Run proxy requires authentication

- GIVEN no bearer token is supplied
- WHEN `POST /bots/:botId/versions/:version/run` is called
- THEN the API responds `401`

#### Scenario: Run proxy maps runtime-api unavailability to 502, never 500

- GIVEN `runtime-api` is unreachable (connection refused or timeout)
- WHEN `POST /bots/:botId/versions/:version/run` is called for a version the caller owns
- THEN the API responds `502`
- AND the API never responds `500` for this failure mode
