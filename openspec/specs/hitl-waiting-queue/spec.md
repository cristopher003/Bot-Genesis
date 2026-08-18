## ADDED Requirements

### Requirement: Waiting session list metadata

The system MUST expose a list of sessions waiting for external resume within a
scope, derived from persisted session variables where `_awaitExternal` is the
boolean `true`. Each item MUST include `sessionId`, `reason`, `token`, and
`updatedAt`, and MAY include `nodeId`. The list MUST NOT include the full
variables object.

#### Scenario: List returns waiting sessions only

- GIVEN two persisted sessions in the same scope, one with `_awaitExternal: true`
  and one without
- WHEN `list_waiting` is called for that scope
- THEN only the waiting session is returned with its reason and token

#### Scenario: Expired sessions are omitted

- GIVEN a waiting session whose `expires_at` is in the past
- WHEN `list_waiting` is called
- THEN that session is not returned

### Requirement: Runtime waiting sessions HTTP API

`runtime-api` MUST provide `GET /sessions/waiting` with required query
parameter `scopeKey`. The response MUST be `{ "items": WaitingSession[] }`.
If the session store is unavailable, the endpoint MUST return 503.

#### Scenario: Empty queue

- GIVEN a valid scopeKey with no waiting sessions
- WHEN GET `/sessions/waiting?scopeKey=…` is called
- THEN the response is 200 with `items: []`
