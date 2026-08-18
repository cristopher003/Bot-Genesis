## ADDED Requirements

### Requirement: Draft waiting-sessions proxy

Control Plane MUST expose `GET /bots/:botId/draft/waiting-sessions` for an
authenticated org member with access to the bot. It MUST query runtime-api with
`scopeKey` equal to `{botId}:0.0.0` (draft run scope) and return
`{ "items": WaitingSession[] }`. Upstream failures MUST map to 502.

#### Scenario: Proxy forwards draft scope

- GIVEN botId `bot-1` and runtime returns one waiting item
- WHEN GET `/bots/bot-1/draft/waiting-sessions` is called with a valid token
- THEN the control plane returns that item and used scopeKey `bot-1:0.0.0`
