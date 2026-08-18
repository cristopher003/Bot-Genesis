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

### Requirement: Paginated List Responses

List endpoints MUST accept `PageRequest` and MUST return `PageResult<T>` from `@bot-genesis/shared-types`.

#### Scenario: List returns PageResult shape

- GIVEN 3 Projects exist for the caller's organization
- WHEN the caller requests the Project list endpoint with a `PageRequest`
- THEN the response body matches `PageResult<Project>` (items, total, page metadata)

### Requirement: JSONB Flow-Schema Validation at Write Time

Creating a BotVersion MUST validate `canvas` and `flow_ir` using `validateCanvas`/`validateFlowIr` from `@bot-genesis/flow-schema` before persisting. Invalid payloads MUST be rejected with `400` and MUST NOT be persisted.

#### Scenario: Invalid canvas is rejected and not persisted

- GIVEN a `POST /bots/:id/versions` request with a `canvas` that fails `validateCanvas`
- WHEN the request is processed
- THEN the API responds `400`
- AND no BotVersion row is inserted for that request

#### Scenario: Valid canvas and flow_ir persist successfully

- GIVEN a `POST /bots/:id/versions` request with `canvas` and `flow_ir` that pass validation
- WHEN the request is processed
- THEN a new BotVersion row is persisted with the given `version` and `schema_version`

### Requirement: Consistent Error Semantics

The system MUST return `401` for missing/invalid authentication, `400` for validation failures, and `404` for resources not found or not owned by the caller's organization.

#### Scenario: Unauthenticated request rejected

- GIVEN no bearer token is supplied
- WHEN a request hits any non-public CRUD endpoint
- THEN the API responds `401`
