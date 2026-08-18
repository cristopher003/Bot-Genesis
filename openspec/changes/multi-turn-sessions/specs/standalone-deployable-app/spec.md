# Standalone Deployable App Specification (Delta)

## ADDED Requirements

### Requirement: SQLite session store for enabled bundles

When `manifest.session.enabled` is true, the standalone runtime MUST persist
conversation variables in a SQLite file under the configured state directory
(default alongside WhatsApp state / `SESSION_STATE_DIR`), keyed by
`(botId, sessionId)`.

#### Scenario: API /run multi-turn on standalone

- GIVEN an exported bundle with `session.enabled=true`
- WHEN `POST /run` is invoked twice with the same `sessionId`
- THEN the second turn observes variables persisted from the first

#### Scenario: Channel adapters that reuse sessionId hydrate store

- GIVEN `session.enabled=true` and any channel adapter that supplies a stable `sessionId`
  (e.g. webchat client or WhatsApp text)
- WHEN two turns arrive with that same `sessionId`
- THEN the second turn's execution is hydrated from the store

#### Scenario: Disabled session ignores store

- GIVEN `session` absent or `enabled=false`
- WHEN multiple turns share a `sessionId`
- THEN the standalone runtime MUST NOT read or write the session store for that bot
