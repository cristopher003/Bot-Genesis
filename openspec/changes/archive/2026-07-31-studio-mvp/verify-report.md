# Verification Report

**Change**: studio-mvp  
**Mode**: Standard (Strict TDD disabled)  
**Date**: 2026-07-31  
**Verdict**: PASS WITH WARNINGS

## Completeness

| Metric | Value |
|---|---:|
| Tasks total | 21 |
| Tasks complete | 21 |
| Tasks incomplete | 0 |

All tasks in `openspec/changes/studio-mvp/tasks.md` are complete.

## Artifact and design consistency

Proposal, design, four OpenSpec delta specs, tasks, source, and tests were reviewed. The implementation follows the planned architecture: shared `compileCanvas`, client-side compilation before save, authoritative server recompilation and normalized IR comparison, transactional `FOR UPDATE` patch allocation, in-memory JWT, and explicit CORS allowlist. The expected Engram artifacts for proposal/spec/design/tasks are absent, so OpenSpec is the authoritative source.

## Executed evidence

Environment: Node v22.23.1 and pnpm 9.15.9.

- Studio Vitest: **PASS — 6/6**.
- Control-plane unit tests: **PASS — 94/94**.
- Flow-schema compiler: **PASS — 15/15** with Vitest single-thread mode.
- Studio production build: **PASS — `next build` exit 0**.
- Control-plane integration: **PASS — 46/46**.

The integration suite was rerun against an isolated temporary Compose project on host port 5433, with a fresh project-scoped volume, `DATABASE_URL=postgres://botgenesis:botgenesis@localhost:5433/botgenesis`, JWT secret, runtime URL, and migrations applied. It was removed with `down --volumes`; the temporary override was deleted. The unrelated PostgreSQL instance on 5432 was not used.

## Spec compliance matrix

| Requirement | Scenario | Passed runtime evidence | Result |
|---|---|---|---|
| Canvas deterministic compilation | Linear canvas compiles | `canvas-compiler.test.ts > compiles a linear canvas deterministically` | COMPLIANT |
| Canvas deterministic compilation | Recompilation stable | same test | COMPLIANT |
| Node/connection mapping | Six node types/config preserved | `canvas-compiler.test.ts > preserves the six base node types and configuration` | COMPLIANT |
| Node/connection mapping | Invalid port rejected | `canvas-compiler.test.ts > rejects incompatible or missing ports` | COMPLIANT |
| Pre-persist validation | Invalid Canvas blocks save | `bot-versions-validation.int-spec.ts > rejects an invalid canvas...` | COMPLIANT |
| Pre-persist validation | Invalid compiled FlowIR blocks version creation | `bot-versions-validation.int-spec.ts > rejects an invalid flowIr...` | COMPLIANT |
| Control-plane CRUD | Invalid Canvas rejected/no row | integration validation test | COMPLIANT |
| Control-plane CRUD | Valid Canvas/IR persists | integration validation round-trip test | COMPLIANT |
| Control-plane CRUD | Invalid llm config rejected | integration provider config test | COMPLIANT |
| Control-plane CRUD | Invalid stt/tts/http config rejected | integration provider config test | COMPLIANT |
| Control-plane CRUD | Chat nodes skip config validation | integration provider config test | COMPLIANT |
| Control-plane CRUD | Unknown type rejected | integration provider config test | COMPLIANT |
| Control-plane CRUD | Next patch assigned | `crud.int-spec.ts > sequential saves...` | COMPLIANT |
| Control-plane CRUD | Concurrent patches do not collide | `crud.int-spec.ts > concurrent saves...` | COMPLIANT |
| CORS | Configured origin allowed | `cors.int-spec.ts > authorizes configured...` | COMPLIANT |
| CORS | Unconfigured origin denied | `cors.int-spec.ts > does not authorize...` | COMPLIANT |
| Immutable dual snapshot | Canvas and IR retained together | integration validation round-trip test | COMPLIANT |
| Immutable dual snapshot | Later save preserves history | concurrent save and run-proxy integration tests | COMPLIANT |
| Server-assigned version | Next patch returned/selected | CRUD sequential save integration and Studio UI flow | COMPLIANT |
| Client cannot choose version | Server ignores proposed value | control-plane service/unit plus integration patch allocation | COMPLIANT |
| Studio session/navigation | Login and open own project/bot | `studio-flow.test.tsx > logs in, navigates...` | COMPLIANT |
| Studio session/navigation | Foreign resource has no data | tenant isolation integration proves 404/no resource leak; no direct Studio error-state assertion | PARTIAL |
| Studio editor | Add/edit compatible flow | compiler tests prove flow semantics; no direct UI test adding/configuring nodes | PARTIAL |
| Studio editor | Invalid connection unchanged | `studio-editor.test.tsx > rejects an invalid port connection...` | COMPLIANT |
| Studio save | Successful save selects result | `studio-flow.test.tsx > logs in, navigates, saves...` | COMPLIANT |
| Studio save | Save error keeps Canvas editable | `studio-flow.test.tsx > keeps the canvas editable...` | COMPLIANT |
| Text playground | Saved text run shows output | Studio UI flow test | COMPLIANT |
| Text playground | Unsaved Canvas blocks run | Studio UI flow test | COMPLIANT |

**Compliance summary**: 26/28 scenarios compliant; 2/28 partially covered; 0 failing.

## Issues

**CRITICAL**: None.

**WARNINGS**:

- The default `flow-schema` Vitest worker pool is unstable under Node 22/tinypool (`RangeError: Maximum call stack size exceeded`); single-thread execution is green.
- Direct Studio UI coverage for cross-organization error rendering and node add/configure editing is deferred. These account for the two partially covered scenarios.
- Studio build reports that the Next.js ESLint plugin is not detected.

## Conclusion

All requested test and build evidence is green, including isolated API integration 46/46. The remaining warnings concern Node 22 Vitest worker-pool tooling and deferred UI coverage; neither is a functional blocker.

**Source traceability**: Engram observation `#355`, `sdd/studio-mvp/verify-report`.
