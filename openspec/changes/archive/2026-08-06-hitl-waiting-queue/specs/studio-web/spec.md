## ADDED Requirements

### Requirement: HITL waiting queue in Studio

Studio MUST show a multi-session HITL queue for the current bot draft that
loads `GET /bots/:botId/draft/waiting-sessions`. Selecting an item MUST set the
playground `sessionId` to that session and allow Resume via the existing
draft/run path with operator-edited variables.

#### Scenario: Select waiting session then resume

- GIVEN the queue lists session `sess-A` with reason `human_review`
- WHEN the operator selects `sess-A` and activates Resume with
  `_awaitExternal: false`
- THEN `runDraft` is called with `sessionId: "sess-A"` and those variables
