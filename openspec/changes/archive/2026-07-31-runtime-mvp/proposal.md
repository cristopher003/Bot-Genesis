# Proposal: runtime-mvp (Épica 5 — runtime MVP)

## Intent

The platform can author and persist flows but cannot **run** them. `flow_executor.execute()` raises `NotImplementedError` unconditionally, `POST /run` exists only to translate that into an HTTP 501, and `standalone-runtime`'s entrypoint inherits the same dead end. Nothing in `packages/provider-contracts` (LLM/STT/TTS/HTTP-tool config shapes) has a single consumer that acts on it, and `packages/observability` has zero real callers. This change delivers the PRD's Épica 5 backlog end-to-end — real node execution, a real LLM/STT/TTS/HTTP-tool adapter layer, real `/run` — and closes the pre-existing validation gap that lets a malformed `llm` node config be persisted today and only explode at execution time.

## Scope

### In Scope

**`packages/flow-executor` — the real engine (LangGraph)**

- A bounded **`FlowIr → LangGraph StateGraph` compiler**: one LangGraph node per `FlowNode`, one edge per `FlowEdge`, plus an explicit shared state schema (FlowIr has none today). This is a translation/adapter layer, **not** a from-scratch execution engine — see exploration.md's *Amendment — LangGraph decision REVERSED* for the full reasoning (LangGraph is the industry standard for exactly this problem and is where the PRD's "agentes complejos"/tool-calling ambition lands; hand-rolling a graph engine we'd maintain forever is the worse trade).
- Node-type dispatch for the 6 base kinds from `@bot-genesis/node-definitions`: `chat_input`, `llm`, `http_tool`, `stt`, `tts`, `chat_output`.
- **Adapters: Protocol + registry** (`ADAPTERS: dict[str, Adapter]` keyed by `config.provider`), one real `openai`-backed implementation each for LLM / STT / TTS. New providers are additive — zero compiler change. API keys resolved at execution time via `os.environ[config.apiKeyEnvVar]` (ADR-0009: schemas carry env-var **names**, never values).
- **HTTP tool node**: real `httpx` client driven by `HttpToolProviderConfig` (`method`/`url`/`headers`/`timeoutMs`), `Authorization` from `os.environ[config.authEnvVar]`, `{{variable}}` substitution.
- **Flow-global policies**: `Policies.timeoutMs`/`maxRetries` applied uniformly to **every** node dispatch. No per-node policy, **no `flow.ir.schema.json` change**.
- **Observability** (first real consumer of `packages/observability`): root `flow.execute` span + one child span per node, tagged `flow_id`/`version`/`session_id`/`node_id`/`node_type`; structured JSON stdout logs on node start/end/error. **No new DB table** — `ExecutionResult.trace_id`/`node_traces` already fit.
- **Error handling**: any node/adapter/timeout failure is mapped into `ExecutionResult(status="error", error=..., trace_id=..., node_traces=[...])` and **returned, never raised**. `ExecutionResult`'s shape is unchanged.
- Deps added to `pyproject.toml`: `langgraph`, `openai`, `httpx` (promoted from workspace dev-dep to a real dependency), plus workspace path deps on `provider-contracts` and `observability` (today it depends only on `flow-schema`).

**`packages/shared-types` — `flowIr` on `RunRequest`**

- Add an **optional** `flowIr` field to `run-request.schema.json`; regenerate **both** the TS and Pydantic sides. Additive and backward-compatible. `RunResult` is unchanged.

**`apps/runtime-api` — `/run` actually executes**

- `RunService.run()` builds the `FlowIr` from `request.flowIr` (rejecting a request without it with `400`, not a silent empty-flow placeholder), calls the real `execute()`, and maps `ExecutionResult` → `RunResult`. Default status code drops from `501` to `200`; `status: "error"` responses stay `200` with an error body (the wire contract already models it). `init_observability()` wired at app startup.

**`apps/control-plane-api` — fail-closed config validation + run proxy**

- **Per-node-type `FlowNode.config` validation** added to `BotVersionsService.create()`'s existing validate-before-persist path: after `validateFlowIr` passes, every node is matched by `FlowNode.type` → `validateLlmProviderConfig` / `validateSttProviderConfig` / `validateTtsProviderConfig` / `validateHttpToolProviderConfig` from `@bot-genesis/provider-contracts`. A malformed config is a **`400` before persist**, reusing the exact `toValidationErrorBody` shape (now carrying the offending `node.id`). Same fail-closed pattern `validateCanvas`/`validateFlowIr` already establish. Unknown node types are rejected; types with no `configContract` (`chat_input`, `chat_output`) are skipped.
- **`POST /bots/:botId/versions/:version/run`** on `BotVersionsController` — mirrors the existing `GET /bots/:botId/versions/:version` addressing, org-scoped via `@CurrentUser()` + `assertBotInOrg`. Resolves the `BotVersion` in-process (repository already exists), builds a `RunRequest` with `flowIr` embedded inline (`flowId` derived from `flowIr.flowId`), and proxies to `runtime-api`'s `/run` via a new injectable client built from `ConfigService.getOrThrow("RUNTIME_API_URL")` (Node 22 global `fetch` — **no new npm dependency**). Returns `RunResult`. `runtime-api`/`standalone-runtime` stay **stateless**: no DB access, no new service-to-service auth story invented.

**Testing** — fake/mock adapter DI: Protocol-based `FakeLlmAdapter`/`FakeSttAdapter`/`FakeTtsAdapter` + a stubbed `httpx` transport, mirroring `ObservabilityHandle(trace_exporter=...)`'s existing DI seam. **No VCR cassettes, no real API keys in CI.**

### Out of Scope

- **Audio transport over HTTP.** `RunRequest.input` keeps `{text}` only — no audio field. STT/TTS node executors are real and unit-tested but **not reachable end-to-end via a voice call** in this change (the PRD's playground is separate scope).
- Export/import and bundle loading (Épica 6); the visual studio UI and playground (Épica 4).
- **Multi-provider support** beyond one real adapter per capability — additive later, no engine change required.
- **Conditional/cyclic flows** — `flow.ir.schema.json` does not model them; revisit when the schema grows branches/subflows.
- **Token streaming** — single blocking response for v1 (`LlmProviderConfig.stream` is accepted by the schema but not honored yet; documented, not silently ignored).
- Persisted/queryable execution-log tables, human-in-the-loop / checkpointing, per-node policies, `flow.ir.schema.json` changes of any kind, `apps/standalone-runtime` code changes.

## Capabilities

### New Capabilities
- `flow-execution`: `FlowIr → StateGraph` compilation, node-type dispatch, flow-global timeout/retry semantics, error-as-value result mapping, span/log emission.
- `provider-adapters`: Protocol + registry contract for LLM/STT/TTS/HTTP-tool, provider resolution by `config.provider`, env-var-name secret resolution (ADR-0009), unknown-provider failure semantics.
- `run-endpoint`: `/run` wire contract — `flowIr`-embedded `RunRequest`, `ExecutionResult → RunResult` mapping, `traceId` propagation, error-status semantics.

### Modified Capabilities
- `control-plane-crud`: extends *Requirement: JSONB Flow-Schema Validation at Write Time* with per-node-type provider-config validation at `BotVersion` creation, and adds the `POST /bots/:botId/versions/:version/run` proxy route to *Requirement: Per-Entity Verb Set* (BotVersion stays immutable — this route neither writes nor mutates).

## Approach

Keep the two-app identical-execution guarantee (ADR-0002) intact by putting **all** execution logic behind the single `flow_executor.execute(flow_ir)` signature — which is why `standalone-runtime` needs zero code changes and inherits the real engine for free. LangGraph is an implementation detail *inside* `packages/flow-executor`; nothing in `runtime-api`, `control-plane-api`, or the wire contracts learns about it. Provider adapters mirror the registry shape `node-definitions` already uses on the TS side, and the same `provider-contracts` JSON Schemas gate configs on **both** ends of the boundary — Ajv at write time in `control-plane-api`, Pydantic/jsonschema at execution time in Python — so validation cannot drift between languages. `ConfigService` (never raw `process.env`) on the TS side; `os.environ[<name from config>]` on the Python side, where the env-var *name* comes from the already-validated schema.

## Affected Areas

| Area | Impact | Description |
|---|---|---|
| `packages/flow-executor/python/flow_executor/executor.py` | Modified | Real `execute()`; stub docstring + `NotImplementedError` removed |
| `packages/flow-executor/python/flow_executor/compiler.py` | New | `FlowIr → StateGraph` compiler + shared state schema |
| `packages/flow-executor/python/flow_executor/nodes/` | New | Per-node-type executors (6 kinds) |
| `packages/flow-executor/python/flow_executor/adapters/` | New | LLM/STT/TTS Protocols + registry + `openai` implementations; `http_tool` client |
| `packages/flow-executor/python/flow_executor/tracing.py` | New | Span + structured-log helpers over `packages/observability` |
| `packages/flow-executor/pyproject.toml` | Modified | +`langgraph`, `openai`, `httpx`; +workspace deps `provider-contracts`, `observability` |
| `packages/flow-executor/tests/` | Modified | Fake-adapter DI suites; existing single-executor regression guard must stay green |
| `packages/shared-types/schemas/run-request.schema.json` (+ generated TS/Pydantic) | Modified | Optional `flowIr` field |
| `apps/runtime-api/app/api/run.py` | Modified | Real execution; `501` → `200`; `flowIr` required at the route level |
| `apps/runtime-api/app/main.py` | Modified | `init_observability()` on startup; description no longer says "stub" |
| `apps/runtime-api/pyproject.toml` | Unchanged | Inherits new deps transitively via `flow-executor` |
| `apps/control-plane-api/src/bot-versions/bot-versions.service.ts` | Modified | Per-node-type config validation in `create()` |
| `apps/control-plane-api/src/bot-versions/node-config-validation.ts` | New | `FlowNode.type` → provider-contracts validator mapping |
| `apps/control-plane-api/src/bot-versions/bot-versions.controller.ts` | Modified | `POST /bots/:botId/versions/:version/run` |
| `apps/control-plane-api/src/bot-versions/runtime-client.service.ts` + `dto/run-bot-version.dto.ts` | New | `fetch`-based proxy to `runtime-api`, `RUNTIME_API_URL` via `ConfigService` |
| `apps/control-plane-api/package.json` | Modified | +`@bot-genesis/provider-contracts` workspace dep |
| `apps/control-plane-api/.env.example`, `docker-compose.yml` | Modified | `RUNTIME_API_URL`; `OPENAI_API_KEY` on the runtime services (dev-only placeholders, never real values) |
| `apps/standalone-runtime` | **Unchanged** | Inherits the real `execute()` — the ADR-0002 proof |
| `packages/flow-schema`, `packages/node-definitions` schemas | **Unchanged** | Consumed as-is; no schema edits |
| `packages/provider-contracts/schemas/{llm,tts,http-tool}-provider.schema.json` | **Modified — amended post-review, was originally "Unchanged"** | Adds `LlmProviderConfig.systemPrompt` (optional), `TtsProviderConfig.model` (**required, breaking-if-used** — see design.md §4a), `HttpToolProviderConfig.body` (optional, `["object","string","null"]`). Requires a real `pnpm turbo run codegen` regen for both TS and Python sides, and fixes to existing TTS test fixtures missing `model`. See design.md's "Architecture Decisions" amendment for the full reasoning. |
| Database schema / migrations | **Unchanged** | No new tables, no migration, no data backfill |

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| LangGraph pulled transitively into the exported `standalone-runtime` bundle (fights export-first minimalism) | High | Accepted, eyes open — the maintenance cost of a bespoke engine is worse. Measure image size in verify; revisit only if it blocks Épica 6. |
| LangGraph's own retry/timeout primitives don't map cleanly onto flow-global `Policies` | Med | `sdd-design` MUST decide concretely: use native support if it exists, otherwise wrap each node dispatch (`asyncio.wait_for` + bounded retry). Not left to apply-time improvisation. |
| Cross-boundary `RunRequest` change touches an already-shipped codegen'd TS+Pydantic contract | Med | Field is **optional and additive**; regenerate both sides in one commit; assert the generated Pydantic model round-trips a `flowIr`-less body. |
| New config validation retroactively rejects flows that were legal to persist yesterday | Med | Validation is **write-path only** — existing rows are never re-validated or migrated. `additionalProperties` behavior of each provider schema must be checked in design before shipping. |
| First inter-app HTTP call in the repo (control-plane → runtime): timeouts, error translation, trace propagation | Med | Explicit client timeout + upstream failures mapped to `502`, never a raw `500`; forward W3C `traceparent` so ADR-0008 correlation survives the hop. |
| Real `openai` keys leaking into CI/tests/logs | Med | Fake adapters only in CI; env-var **names** in configs, values never logged; smoke test with a real key is manual and documented. |
| STT/TTS shipped but unreachable end-to-end (no audio in `/run`) | High | Deliberate and stated. Unit-tested at the node level; wiring waits for the playground's audio contract. |

## Rollback Plan

1. **Code**: revert the change's commits. `execute()` returns to its `NotImplementedError` stub, `/run` returns `501` again, `standalone-runtime` reverts implicitly (it has no code of its own to undo).
2. **Data**: nothing to roll back — **no schema change, no migration, no backfill**. Every `BotVersion` persisted during this change remains valid under the previous validation rules (the new check only ever *narrows* what's accepted).
3. **Contract**: `flowIr` is optional, so reverting `run-request.schema.json` + regenerating codegen breaks no stored payload; the field is never persisted, only transported.
4. **Ops**: drop `RUNTIME_API_URL` / `OPENAI_API_KEY` from `.env.example` and compose. No secret is ever committed, so there is nothing to rotate on revert.
5. **Partial rollback** — three independently revertible axes:
   - *Executor* (`packages/flow-executor` + `runtime-api`) — revert alone if LangGraph proves wrong; the control-plane proxy then returns `502` and nothing else breaks.
   - *Config validation* (`bot-versions.service.ts` + one new file) — revert alone to re-permit previously-rejected configs.
   - *Run proxy* (one controller method + one provider + one DTO) — remove for a `404` on that route only; every other CRUD route is untouched.

## Dependencies

- New Python: `langgraph`, `openai`, `httpx` (real dep, not dev). New workspace deps: `flow-executor` → `provider-contracts`, `observability`; `control-plane-api` → `@bot-genesis/provider-contracts`.
- Existing: `@bot-genesis/flow-schema` validators, `@bot-genesis/provider-contracts` (TS + Python validators), `packages/observability`, `BotVersionsRepository` (org-scoped).
- ADR-0002 (export-first / identical execution), ADR-0006 (FastAPI + Python), ADR-0008 (OpenTelemetry), ADR-0009 (secrets discipline).
- Runtime env: `OPENAI_API_KEY` (or whatever `apiKeyEnvVar` names) present in the runtime process; `RUNTIME_API_URL` in the control plane.

## Success Criteria

- [ ] A `chat_input → llm → chat_output` flow executes end-to-end through `POST /run` and returns a real assistant response in `RunResult.output.text` — with a **fake adapter** in the automated test, and with a **real `OPENAI_API_KEY`** in a documented manual smoke test.
- [ ] An `llm` node whose `config` fails `validateLlmProviderConfig` is rejected with **`400` at `POST /bots/:botId/versions`** (creation time), the response names the offending `node.id`, and **nothing is persisted** — verified by an integration test that re-reads the version list.
- [ ] The same malformed config is *not* reachable at execution time, because it can no longer be stored.
- [ ] `apps/standalone-runtime` has **zero** source-file diffs, and its test calling `run_standalone(flow_ir)` executes the same flow with the same output as `/run` — the ADR-0002 identical-execution guarantee, asserted, not assumed.
- [ ] `flow_executor.execute()` **never raises** for a schema-valid `FlowIr`: adapter failure, HTTP-tool failure, unknown node type, unknown provider, and timeout each return `ExecutionResult(status="error", ...)` with a populated `trace_id` — one test per case.
- [ ] `Policies.timeoutMs` short enough to trip a deliberately slow fake adapter produces `status="error"`, and `maxRetries: 2` results in exactly 3 adapter invocations (asserted on the fake).
- [ ] `POST /bots/:botId/versions/:version/run` returns `404` for a version in another organization, `401` without a token, and `502` (never `500`) when `runtime-api` is unreachable.
- [ ] Executing one flow emits a root `flow.execute` span with exactly one child span per executed node, captured via an injected in-memory `SpanExporter`; `RunResult.traceId` equals the root span's trace id.
- [ ] `stt` and `tts` node executors are unit-tested against fake adapters; **no** audio field exists on `RunRequest` (asserted — the out-of-scope boundary is enforced by the schema, not by convention).
- [ ] No test, log line, or committed file contains a real API key; CI passes with **no** provider credentials configured.
- [ ] `turbo run lint typecheck test build` green; both CI jobs (`node`, `python`) green.
