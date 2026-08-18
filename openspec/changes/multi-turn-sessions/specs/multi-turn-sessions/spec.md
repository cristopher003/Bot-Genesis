# Multi-turn Sessions Specification

## ADDED Requirements

### Requirement: Session policy on manifest

When a bundle declares `manifest.session`, the object MUST include `enabled`
(boolean). When `enabled` is true, `ttlSeconds` MUST be a positive integer within
the allowed range (implementation default 86400 if omitted). Bundles WITHOUT
`session` MUST remain stateless across turns.

#### Scenario: Enabled session persists variables

- GIVEN a bundle with `session.enabled=true` and a flow that sets `variables.step`
- WHEN turn 1 runs with `sessionId=S` and turn 2 runs with the same `sessionId`
- THEN turn 2 MUST see `variables.step` from turn 1 before graph execution

#### Scenario: Missing session policy is stateless

- GIVEN a bundle without `manifest.session`
- WHEN two turns run with the same `sessionId`
- THEN turn 2 MUST NOT receive variables written only in turn 1 via the session store

### Requirement: Session store load/save/delete

The runtime MUST provide a durable SessionStore with load, save (TTL), and delete.
Expired rows MUST be treated as misses (lazy purge).

#### Scenario: TTL expiry clears state

- GIVEN a saved session whose `expires_at` is in the past
- WHEN load is invoked
- THEN the store returns a miss
- AND the expired row is removed or ignored thereafter

#### Scenario: Delete is idempotent

- GIVEN a missing or existing session row
- WHEN delete is invoked
- THEN the operation succeeds without error
- AND a subsequent load is a miss

### Requirement: End session via reserved variable

When execution succeeds and final `variables._endSession` is boolean `true`, the
runtime MUST delete the session and MUST NOT save the closed map for reuse.

#### Scenario: End session on success

- GIVEN an active session and a flow that sets `_endSession` to true
- WHEN the run completes with `status=success`
- THEN the store has no row for that `(scopeKey, sessionId)`
- AND a later turn with the same id starts with empty stored variables

### Requirement: Scope isolation

Session rows MUST be keyed by `(scopeKey, sessionId)` so two bots or draft vs
published version cannot read each other's variables.

#### Scenario: Different scope keys do not share state

- GIVEN the same `sessionId` used under two different `scopeKey` values
- WHEN each scope saves distinct `variables.step`
- THEN load for scope A MUST NOT return scope B's variables

### Requirement: Secrets never enter the session store

The session store MUST persist only flow `variables`. It MUST NOT persist
`secretOverlay` values or environment secret material (ADR-0009).

#### Scenario: Overlay not stored

- GIVEN a hosted run that supplies `secretOverlay`
- WHEN variables are saved after success
- THEN the stored JSON MUST NOT contain overlay secret values
