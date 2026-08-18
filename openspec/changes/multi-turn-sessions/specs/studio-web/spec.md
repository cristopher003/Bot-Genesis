# Studio Web Specification (Delta)

## ADDED Requirements

### Requirement: Multi-turn playground session

While testing a draft in the playground, Studio MUST reuse a single `sessionId`
across consecutive runs until the user starts a new conversation.

#### Scenario: Consecutive playground runs share sessionId

- GIVEN the user is in draft playground view
- WHEN they send message A and then message B without resetting
- THEN both `runDraft` calls include the same `sessionId`

#### Scenario: Nueva conversación rotates session

- GIVEN an active playground `sessionId`
- WHEN the user activates “Nueva conversación”
- THEN subsequent runs use a different `sessionId`
- AND prior conversation variables MUST NOT apply (new id and/or server clear)

### Requirement: Inspect session variables

After a draft run, Studio MUST surface returned `variables` (when present) in the
playground inspection UI so authors can see `step` and related state.

#### Scenario: Step visible after run

- GIVEN a successful draft run whose result includes `variables.step`
- WHEN the playground shows the result
- THEN the user can see the `step` value without opening raw network tools
