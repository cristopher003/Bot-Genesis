## ADDED Requirements

### Requirement: Standalone waiting sessions endpoint

The standalone serve app MUST expose `GET /sessions/waiting` that lists waiting
sessions for `manifest.botId` as scope. Response shape MUST match
`{ "items": WaitingSession[] }`.

#### Scenario: Standalone lists waiting after await

- GIVEN a served bundle whose session store has a waiting row for the botId
- WHEN GET `/sessions/waiting` is called
- THEN the response includes that sessionId and reason
