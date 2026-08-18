# Delta for Control Plane CRUD

## MODIFIED Requirements

### Requirement: JSONB Flow-Schema Validation at Write Time

Creating a BotVersion MUST validate `canvas` and `flow_ir` using `validateCanvas`/`validateFlowIr` from `@bot-genesis/flow-schema` before persisting. Invalid payloads MUST be rejected with `400` and MUST NOT be persisted. Additionally, after `validateFlowIr` passes, every `FlowNode` MUST be matched by `type` to its provider-contracts validator (`validateLlmProviderConfig`/`validateSttProviderConfig`/`validateTtsProviderConfig`/`validateHttpToolProviderConfig`) and that config MUST validate before persisting. Node types with no `configContract` (`chat_input`, `chat_output`) MUST be skipped. An unrecognized `FlowNode.type` MUST also be rejected before persist. For a valid creation, the API MUST atomically assign the next patch SemVer for that bot and persist the version; it MUST NOT trust a client-proposed version.

(Previously: a creación válida persistía la versión incluida por el cliente.)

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

## ADDED Requirements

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
