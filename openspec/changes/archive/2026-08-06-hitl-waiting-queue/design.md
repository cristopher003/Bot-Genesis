# Design: hitl-waiting-queue

## Technical Approach

Add `list_waiting` to session stores; expose read-only HTTP list APIs;
Studio inbox selects a session and reuses existing Resume (`draft/run`).

## Architecture Decisions

### Decision: Store owns waiting discovery

**Choice**: Filter persisted variables where `_awaitExternal is True`.
**Alternatives**: Separate waiting table; Studio-only memory.
**Rationale**: Source of truth already is SessionStore; no dual write.

### Decision: Metadata only in list response

**Choice**: `{ sessionId, reason, token, nodeId?, updatedAt }` — no full variables.
**Rationale**: Avoid PII dump; Resume JSON remains operator-edited.

### Decision: Draft scope `{botId}:0.0.0`

**Choice**: CP waiting-sessions uses the same scope as draft/run
(`flowId=botId`, `version=0.0.0`).
**Rationale**: Matches `BotDraftsService.run` today.

### Decision: No claim / lock

**Choice**: Optimistic resume; last write wins.
**Rationale**: Out of scope for MVP; avoids Redis/locks.

## Sequence

```
Agent UI → GET CP /bots/:id/draft/waiting-sessions
         → GET runtime /sessions/waiting?scopeKey={botId}:0.0.0
         → SessionStore.list_waiting
Agent picks sessionId → set playground session → Resume → POST draft/run
```

## File Changes

| Path | Change |
|------|--------|
| `flow_executor/sessions.py` | `WaitingSession`, `list_waiting` Protocol + Sqlite |
| `runtime-api/app/sessions.py` | Postgres `list_waiting` |
| `runtime-api/app/api/sessions.py` | GET `/sessions/waiting` |
| `standalone-runtime/server.py` | GET `/sessions/waiting` |
| `runtime-client.service.ts` | `listWaitingSessions(scopeKey)` |
| `bot-drafts.*` | GET `waiting-sessions` |
| `studio-web` page + client + tests | Cola UI |
| docs | manual + roadmap #18 |

## Test Plan

- Pytest: SqliteSessionStore list_waiting filters boolean true + TTL
- Runtime/standalone: GET returns items after waiting save
- CP unit: proxy maps scope
- Studio: refresh cola + select session → Resume with that sessionId
