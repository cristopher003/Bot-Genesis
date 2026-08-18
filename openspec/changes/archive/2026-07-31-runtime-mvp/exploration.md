# Exploration: runtime-mvp (Épica 5 — runtime MVP)

## Current State

- `apps/runtime-api/app/api/run.py` — real `/run` route, validates `RunRequest`, builds an **empty placeholder** `FlowIr(nodes=[], edges=[])`, calls `flow_executor.execute()`, catches `NotImplementedError`, returns HTTP 501.
- `packages/flow-executor/python/flow_executor/executor.py` — real `ExecutionResult` dataclass (`status/output/error/trace_id/node_traces`) + `execute()` unconditionally raising `NotImplementedError`. Docstring explicitly defers LangGraph-vs-custom-interpreter to this Épica.
- `apps/runtime-api/pyproject.toml` deps: fastapi, uvicorn, flow-schema, flow-executor, provider-contracts, observability, shared-types. **No LLM SDK, no LangGraph, no DB driver, no real (non-dev) `httpx`.** `httpx` exists only as a workspace `dev` dependency for FastAPI's TestClient — confirmed via grep.
- `packages/provider-contracts/schemas/*.json` (real): `LlmProviderConfig` (`provider`,`model`,`temperature`,`maxTokens`,`topP`,`stream`,`baseUrl`,`apiKeyEnvVar`), `SttProviderConfig` (`provider`,`model`,`language`,`sampleRateHz`,`apiKeyEnvVar`), `TtsProviderConfig` (`provider`,`voice`,`language`,`format`,`speakingRate`,`apiKeyEnvVar`), `HttpToolProviderConfig` (`method`,`url`,`headers`,`timeoutMs`,`authEnvVar`). All already ADR-0009-correct: env-var **names**, never secret values.
- `packages/flow-schema/schemas/flow.ir.schema.json` — `FlowNode.config` validated only as generic `{"type":"object"}`; `Policies` is flow-global (`timeoutMs`,`maxRetries`), no per-node policy, no cycles/conditional edges modeled at all.
- `packages/node-definitions/src/index.ts` — `BASE_NODE_DEFINITIONS` (the 6 kinds + port shapes + `configContract` pointers) — a ready-made dispatch-table shape for a custom interpreter.
- `apps/control-plane-api/src/bot-versions/bot-versions.service.ts` `create()` — calls `validateCanvas`/`validateFlowIr` (Ajv) + a `flowIr.version === dto.version` cross-check. **Confirmed: does NOT validate individual `FlowNode.config` against provider-contracts schemas by node type.** A malformed `llm` config can be persisted today and would only fail at execution time — a real gap.
- BotVersion route is `GET /bots/:botId/versions/:version`, org-scoped via global `JwtAuthGuard`. `domain-persistence`'s archived design.md anticipated `run.py`'s comment about needing to fetch a flow by flowId/version, but never wired it.
- `shared_types.RunRequest` (already schema-frozen, codegen'd): `schemaVersion`,`flowId`,`version`,`sessionId?`,`input:{text}`,`variables?`. **No `flowIr` field, no `botId`, no `organizationId`, no audio field.** Its own docstring says "apps/studio-web and apps/control-plane-api (TS) **build/proxy** it" — proxying was already the intended design.
- Auth is user-scoped HS256 JWT (`sub`+`organizationId` only); no service-account/client-credentials concept exists. A `@Public()` decorator escape hatch exists (used for `/health`) but no service-to-service auth story exists anywhere yet — this would be the first inter-app authenticated HTTP call in the project.
- `apps/standalone-runtime/src/standalone_runtime/entrypoint.py` — `run_standalone()` delegates straight to `execute()`, deliberately doesn't catch `NotImplementedError`. Bundle loading is Épica 6 scope, untouched.
- `packages/observability` — real OTel Python wrapper (`init_observability`/`get_tracer`/`get_meter`, DI hook for fake exporters in tests), unused by runtime-api/flow-executor so far — directly reusable pattern for fake LLM/STT/TTS adapters too.

## Affected Areas

- `packages/flow-executor/python/flow_executor/executor.py` — real interpreter, node dispatch, policy handling
- `packages/flow-executor/pyproject.toml` — needs real `httpx` + an LLM SDK (`openai`) added
- `packages/flow-executor/tests/` — new adapter-level fake-provider tests
- `apps/runtime-api/app/api/run.py` — needs a real flow-resolution path (shape depends on the delivery decision)
- `packages/shared-types/schemas/run-request.schema.json` (+ codegen'd TS/Pydantic) — likely needs an optional `flowIr` field
- `apps/control-plane-api/src/bot-versions/bot-versions.service.ts` — candidate site for per-node-type config validation and/or `/run` proxy logic
- `apps/standalone-runtime` — no code changes, inherits real `execute()` for free
- `packages/observability` — first real consumer wiring

## Approaches

### 1. LangGraph vs custom interpreter

1. **LangGraph-based compiler** — Pros: battle-tested cycles/checkpointing/human-in-loop. Cons: `flow.ir.json` is a fixed acyclic DAG today, none of LangGraph's differentiators are used; requires inventing a `FlowIr→StateGraph` compiler + a shared-state schema FlowIr doesn't have; heavy dependency transitively pulled into `standalone-runtime`'s exported bundle (fights export-first minimalism). Effort: Medium-High.
2. **Custom interpreter** — topological walk of `nodes`/`edges`, `dict[str, NodeHandler]` dispatch by `node.type` (mirrors `node-definitions`' registry pattern). Pros: directly aligned with existing schema, minimal footprint, easy per-node testing. Cons: would need real extension if cycles/branching are added later (schema doesn't support them either, so not a current blocker). Effort: Low-Medium.

Streaming/cancellation: PRD's MVP scope names no token-streaming requirement — recommend a single blocking response for v1; cancellation via per-node `asyncio.wait_for(timeout=policies.timeoutMs)`.

**Recommendation: custom interpreter, not LangGraph** — for this schema shape and MVP scope, LangGraph is pure indirection with an unused value proposition and a heavier exported-bundle footprint. Revisit only if the schema later grows cycles/conditional branching/subflows.

### 2. LLM adapter design

Protocol + registry pattern: `LlmAdapter.complete(messages, config)`, `ADAPTERS: dict[str, LlmAdapter]` keyed by `config.provider`, one concrete `openai` adapter for MVP — new providers later are additive, no interpreter change. API keys resolved via `os.environ[config.apiKeyEnvVar]` at execution time (ADR-0009-compliant, already modeled in the schema). **Gap found and flagged**: control-plane-api does not validate `FlowNode.config` against provider-contracts schemas by node type at BotVersion-creation time — recommend closing this (cross-app, TypeScript-side change) either in this Épica or as an explicit fast-follow.

### 3. STT/TTS adapters

Recommend real, testable single-provider node executors (reuse `openai`'s audio endpoints to avoid a second SDK) operating at the flow-node level, NOT a full audio/voice pipeline (that's playground/Épica-4-adjacent scope). Explicitly flag: `run-request.schema.json`'s `input` only carries `{text}` — no audio field — so end-to-end voice-via-`/run` is out of this Épica's recommended boundary even though the stt/tts node executors themselves are real and tested.

### 4. HTTP tool node

Real `httpx.Client` (sync/blocking) driven by `HttpToolProviderConfig`, `{{variable}}` placeholder substitution, `Authorization` header from `os.environ[config.authEnvVar]`. `httpx` must be promoted from workspace dev-dependency to a real dependency of `packages/flow-executor`. Flag: `Policies.maxRetries`/`timeoutMs` are flow-global, not per-node — recommend applying uniformly across all node dispatches for simplicity; needs an explicit decision in design.

### 5. FlowIr delivery to runtime (central open question)

- **Option A** — runtime-api fetches from control-plane-api itself (`botId`+`version` in `/run`). Requires inventing a brand-new service-to-service auth story from zero (control-plane-api's JWT is user-scoped only), a new HTTP client dependency in runtime-api, and `botId`/`organizationId` fields `RunRequest` doesn't have. Largest net-new surface area.
- **Option B/C (recommended)** — control-plane-api resolves the BotVersion in-process (it already can, org-scoped) and proxies to runtime-api with the `flowIr` embedded inline; requires only an optional `flowIr` field added to `RunRequest`'s already-shipped schema. Directly supported by `RunRequest`'s own docstring ("control-plane-api build/proxy it") — this was already the intended design, not new. Keeps `runtime-api`/`standalone-runtime` as pure, stateless, zero-DB, zero-new-auth executors of the identical `FlowIr` contract (the real ADR-0002 differentiator).

**Recommendation: Option B/C.** Smallest net-new surface area, no invented auth infrastructure, preserves the two-app identical-execution guarantee.

### 6. Session logs

Reject a new execution-log DB table (scope creep, no PRD requirement demands persisted/queryable logs). Recommend: OTel spans (root `flow.execute` span + one child span per node, tagged `trace_id`/`session_id`, first real use of `packages/observability`) + structured JSON stdout logs per node start/end/error. Satisfies "logs básicos"/"trazabilidad mínima" with no schema changes; `ExecutionResult.trace_id`/`node_traces` already fit this shape as-is.

### 7. Testing approach

Recommend fake/mock adapter DI (`FakeLlmAdapter`/etc. implementing the same Protocol), mirroring the DI pattern already established by `observability.ObservabilityHandle`'s `trace_exporter` param. Rejects VCR-cassette infra (unjustified new dependency for MVP scope) and real-API-key-in-CI (costly, flaky, against ADR-0009 spirit).

## Recommendation

Custom interpreter (no LangGraph) + Protocol/registry adapters for LLM/STT/TTS (one real `openai`-backed implementation each) + real `httpx`-based `http_tool` node + OTel spans/structured logs for session tracing (no new DB tables) + fake-adapter DI for tests + resolve FlowIr delivery via an optional `flowIr` field on `RunRequest` with control-plane-api proxying (keeping `runtime-api`/`standalone-runtime` stateless). `ExecutionResult` needs no shape changes. `apps/standalone-runtime` needs no code changes this Épica.

## Risks

- Cross-boundary `RunRequest` schema change (adding `flowIr`) touches an already-shipped, codegen'd TS+Pydantic contract — must regenerate both sides carefully.
- Control-plane-api's missing per-node-type config validation is a pre-existing gap independent of this Épica; leaving it unaddressed means bad provider configs surface as runtime errors instead of at BotVersion-creation time (a regression from this codebase's established "fail closed before persist" pattern).
- `Policies.maxRetries`/`timeoutMs` being flow-global (not per-node) is underspecified — needs an explicit interpreter-design decision.
- No audio transport in `/run`'s wire contract yet — STT/TTS node executors will be real but not reachable end-to-end via HTTP without a further, deliberately out-of-scope schema change.
- LangGraph rejection is scoped to the current schema shape, not permanent — revisit if cycles/branching/subflows are added later.

## Open Questions for sdd-propose — RESOLVED (user decisions)

1. ~~FlowIr-delivery contract shape~~ — **RESOLVED**: optional `flowIr` field on `RunRequest`, control-plane-api proxies. Confirmed as recommended.
2. ~~Config-validation gap~~ — **RESOLVED**: fix it in THIS change (add per-node-type `FlowNode.config` validation against `provider-contracts` schemas to `control-plane-api`'s `BotVersion` creation path), not deferred.
3. ~~Per-node vs. flow-global policies~~ — **RESOLVED**: flow-global. `Policies.timeoutMs`/`maxRetries` apply uniformly to every node dispatch. No per-node policy, no schema change.

## Amendment — LangGraph decision REVERSED (user pushback, confirmed correct)

**This exploration's Section 1 recommendation ("custom interpreter, not LangGraph") is SUPERSEDED.** The user pushed back with a stronger argument than this exploration weighed: LangGraph is the de facto industry-standard tool for exactly this problem (agent/workflow graph execution with retries, streaming, memory, and — critically — the tool-calling loops that "agentes complejos" per the PRD's own stated ambition will need). This exploration's two reasons against it (today's schema is a simple acyclic DAG; LangGraph adds bundle weight to the exported package) are real but insufficient to justify hand-rolling a bespoke graph-execution engine that the team would then have to maintain indefinitely — especially given the product's explicit intent to grow toward complex, tool-calling agents, which is precisely LangGraph's core competency.

**Final decision: use LangGraph.** The actual "custom" work this change does is a bounded, one-time **`FlowIr → LangGraph StateGraph` compiler** — a translation layer (one LangGraph node per `FlowNode`, one edge per `FlowEdge`), not a from-scratch execution engine. This is normal integration work, not "reinventing the wheel." `sdd-design` must design this compiler layer concretely (node function signatures, state schema, how `Policies.timeoutMs`/`maxRetries` map onto LangGraph's own retry/timeout mechanisms if it has native support, or wrap the dispatch if not).

## Status

Ready for proposal. All open questions resolved by the user; proceed to `sdd-propose` with: LangGraph (via a FlowIr→StateGraph compiler), per-node-type config validation added to control-plane-api's BotVersion creation path, flow-global policies, optional `flowIr` field on `RunRequest` with control-plane-api proxying, Protocol/registry LLM/STT/TTS adapters (openai for MVP), real httpx-based HTTP tool node, OTel-based session logs, fake-adapter DI for tests.
