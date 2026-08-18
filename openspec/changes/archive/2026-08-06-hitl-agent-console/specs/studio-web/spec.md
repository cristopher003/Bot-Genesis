# Spec delta: studio-web

## ADDED Requirements

### Requirement: HITL resume panel in playground

When the latest playground `RunResult.status` is `waiting`, Studio MUST show an
agent/resume panel that includes:

- read-only await reason and token (from `awaitExternal`)
- editable JSON for resume `variables` (default MUST clear the wait flag)
- optional ack text for `input.text`
- a Resume control that calls draft run with the **same** playground `sessionId`
  and the parsed `variables`

#### Scenario: Resume after waiting

- GIVEN playground result status is `waiting` with `awaitExternal.token`
- AND the operator sets variables including `"_awaitExternal": false`
- WHEN they activate Resume
- THEN Studio calls `POST .../draft/run` with that sessionId and variables
- AND displays the new RunResult

#### Scenario: Invalid resume JSON blocks submit

- GIVEN the variables textarea is not valid JSON object
- WHEN Resume is activated
- THEN Studio MUST NOT call the API
- AND MUST show a validation error

---

### Requirement: runDraft accepts variables

The Studio control-plane client `runDraft` MUST accept optional `variables`
(`Record<string, unknown>`) and include them in the request body when present.

#### Scenario: Client sends variables

- GIVEN `runDraft(botId, text, { sessionId, variables: { _awaitExternal: false } })`
- WHEN the request is sent
- THEN the JSON body includes `variables._awaitExternal === false`
