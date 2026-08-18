# Tasks: hitl-waiting-queue

## Phase 1: Session store

- [x] 1.1 Add `WaitingSession` + `list_waiting` to Protocol and SqliteSessionStore
- [x] 1.2 Add `list_waiting` to PostgresSessionStore
- [x] 1.3 Pytest for Sqlite list_waiting (filter + expiry)

## Phase 2: HTTP APIs

- [x] 2.1 runtime-api `GET /sessions/waiting`
- [x] 2.2 standalone `GET /sessions/waiting`
- [x] 2.3 CP RuntimeClient + `GET .../draft/waiting-sessions` + tests

## Phase 3: Studio + docs

- [x] 3.1 Client `listDraftWaitingSessions` + cola UI + tests
- [x] 3.2 Manual + roadmap; verify-report
