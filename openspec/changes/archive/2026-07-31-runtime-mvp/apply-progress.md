# Apply Progress: runtime-mvp

**Mode**: Standard (Strict TDD not active for this project)
**Batches applied**: 6 (FINAL — all 11 phases complete)

## Batch 1 — Phase 1 (Provider-Contracts Schema Changes) + Phase 2 (shared-types flowIr)

### Completed Tasks

- [x] 1.1 Added optional `systemPrompt` (string, minLength 1) to `packages/provider-contracts/schemas/llm-provider.schema.json`.
- [x] 1.2 Added REQUIRED `model` (string, minLength 1, no default) to `packages/provider-contracts/schemas/tts-provider.schema.json` — breaking-if-used, per design.md §4a-B.
- [x] 1.3 Added optional `body` (`["object","string","null"]`) to `packages/provider-contracts/schemas/http-tool-provider.schema.json`. `stt-provider.schema.json` left untouched.
- [x] 1.4 Ran real codegen: `pnpm turbo run codegen --filter=@bot-genesis/provider-contracts` — regenerated both `src/generated/types.ts` and `python/provider_contracts/generated/models.py`. Neither file was hand-edited.
- [x] 1.5 Read the regenerated output in full. Matches design.md §4a's predicted shapes exactly:
  - No hoisted named type for the `body` union on either side (TS: inline `{[k:string]:unknown} | string | null`; Python: `dict[str, Any] | str | None`).
  - `from typing import Any` correctly preserved through `codegen.mjs`'s import merger (confirmed at the top of `models.py`: `from typing import Any, Literal`).
  - No deltas versus design's snippets for the schema-generation side. **One delta WAS found — not in codegen output, but in the hand-written Ajv wrapper** — see "Deviations" below.
- [x] 1.6 Fixed all 5 blast-radius TTS fixtures named in design.md §4a-B's table (`tests/test_validators.py::test_accepts_valid_config`, `::test_pydantic_round_trip`, `::test_rejects_invalid_format_enum`; `test/validators.test.ts`'s `"accepts a valid TTS config"` and `"rejects an invalid audio format enum value"`), including the two that would otherwise pass for the wrong reason.
- [x] 1.7 Added new contract test cases (both TS + Python): `systemPrompt` present/absent both valid (LLM); `model`-less TTS rejected with `missingProperty === "model"` (TS) / message containing `"model"` (Python); `body` valid as object/string/null (http-tool).
- [x] 1.8 Re-ran full provider-contracts suites. TS: 21/21 passed. Python: 21/21 passed. The only pre-fix failure class was the 5 known TTS fixtures, PLUS one unpredicted failure (Ajv `strictTypes` rejecting the `body` type array) — investigated and fixed at its root cause, not patched around. See Deviations.
- [x] 1.9 Re-ran downstream suites: `packages/flow-executor` (6/6 pytest, unmodified — package does not yet depend on provider-contracts), `apps/control-plane-api` (58/58 Jest, unmodified — package does not yet depend on provider-contracts either). Confirmed via `turbo run test --filter=@bot-genesis/control-plane-api --dry=json` that turbo's `codegen`-as-`dependsOn` mechanism correctly appears in the task graph for packages that DO currently depend on a codegen'd package (`@bot-genesis/shared-types#codegen`, `@bot-genesis/flow-schema#codegen`). Provider-contracts itself is not yet a workspace dependency of either downstream package — that dependency edge is added in Phase 3 (`flow-executor/pyproject.toml`) and Phase 8 (`control-plane-api/package.json`), which are out of this batch's scope. This is a scope-honest partial on the "re-triggered correctly" phrasing: the mechanism is proven to work generically; it has not yet been exercised specifically for provider-contracts because nothing consumes it yet.
- [x] 2.1 Added optional `flowIr: {"type": "object"}` to `packages/shared-types/schemas/run-request.schema.json`, verbatim per design.md §9's diff (including the exact description text).
- [x] 2.2 Regenerated TS + Pydantic via `pnpm turbo run codegen --filter=@bot-genesis/shared-types`. Verified output matches design.md §9 exactly:
  - TS: `flowIr?: { [k: string]: unknown };`
  - Python: `flowIr: dict[str, Any] | None = Field(None, description='...')`
  - No deltas.
- [x] 2.3 Added round-trip backward-compat test on both sides: `RunRequest.model_validate(gate.data)` for a flowIr-less body succeeds and yields `run_request.flowIr is None` (Python, pytest); `validateRunRequest(validRequest)` on a flowIr-less body succeeds and `result.data` has no `flowIr` key (TS, Vitest). Also added the inverse case: a request WITH an inline `flowIr` object validates and round-trips correctly.

### Files Changed

| File | Action | What Was Done |
|------|--------|---------------|
| `packages/provider-contracts/schemas/llm-provider.schema.json` | Modified | +optional `systemPrompt` (string, minLength 1) |
| `packages/provider-contracts/schemas/tts-provider.schema.json` | Modified | +REQUIRED `model` (string, minLength 1, no default); `required` array updated |
| `packages/provider-contracts/schemas/http-tool-provider.schema.json` | Modified | +optional `body` (`["object","string","null"]`) |
| `packages/provider-contracts/src/generated/types.ts` | Regenerated | Real `pnpm codegen` output — not hand-edited |
| `packages/provider-contracts/python/provider_contracts/generated/models.py` | Regenerated | Real `pnpm codegen` output (via `uv run datamodel-codegen`) — not hand-edited |
| `packages/provider-contracts/src/validators.ts` | Modified | Added `allowUnionTypes: true` to the `Ajv2020` constructor options — REQUIRED fix, not optional polish; see Deviations |
| `packages/provider-contracts/tests/test_validators.py` | Modified | Fixed 3 TTS fixtures (added `model`); added `VALID_TTS` constant; added `systemPrompt` present/absent cases; added `test_rejects_missing_model`; added 3 `body` cases (object/string/null) |
| `packages/provider-contracts/test/validators.test.ts` | Modified | Fixed 2 TTS tests (added `model`); added `systemPrompt` present/absent cases; added missing-`model` rejection case; added 3 `body` cases (object/string/null) |
| `packages/shared-types/schemas/run-request.schema.json` | Modified | +optional `flowIr: {"type": "object"}` |
| `packages/shared-types/src/generated/types.ts` | Regenerated | Real `pnpm codegen` output |
| `packages/shared-types/python/shared_types/generated/models.py` | Regenerated | Real `pnpm codegen` output |
| `packages/shared-types/tests/test_validators.py` | Modified | Added flowIr-less round-trip test (`flowIr is None`) + flowIr-present round-trip test |
| `packages/shared-types/test/validators.test.ts` | Modified | Added flowIr-less round-trip test (`data` has no `flowIr` key) + flowIr-present acceptance test |
| `openspec/changes/runtime-mvp/tasks.md` | Modified | Marked 1.1-1.9, 2.1-2.3 complete with inline notes on deltas/caveats |

### Final Regenerated Field Shapes (for Phase 3+ to read directly)

**`LlmProviderConfig`** (TS `interface` / Python `BaseModel`, both `extra`/`additionalProperties: false`):
```ts
schemaVersion: "2026-01";
provider: string;
model: string;
systemPrompt?: string;        // NEW — optional
temperature?: number;          // default 1 (annotation only, not injected)
maxTokens?: number;
topP?: number;
stream?: boolean;              // default false (annotation only)
baseUrl?: string;
apiKeyEnvVar?: string;
```
```python
schemaVersion: Literal['2026-01']
provider: constr(min_length=1)
model: constr(min_length=1)
systemPrompt: constr(min_length=1) | None = None     # NEW
temperature: confloat(ge=0.0, le=2.0) | None = 1
maxTokens: conint(ge=1) | None = None
topP: confloat(ge=0.0, le=1.0) | None = None
stream: bool | None = False
baseUrl: AnyUrl | None = None
apiKeyEnvVar: constr(min_length=1) | None = None
```

**`TtsProviderConfig`** — `model` is now REQUIRED (breaking-if-used):
```ts
schemaVersion: "2026-01";
provider: string;
model: string;                 // CHANGED — was absent, now REQUIRED (not `model?:`)
voice: string;
language?: string;
format?: "mp3" | "wav" | "ogg" | "pcm";
speakingRate?: number;
apiKeyEnvVar?: string;
```
```python
schemaVersion: Literal['2026-01']
provider: constr(min_length=1)
model: constr(min_length=1) = Field(...)   # CHANGED — was absent, now REQUIRED (Field(...), no default)
voice: constr(min_length=1)
language: constr(min_length=2) | None = None
format: Format | None = 'mp3'               # Format = Enum(mp3, wav, ogg, pcm)
speakingRate: confloat(ge=0.25, le=4.0) | None = 1
apiKeyEnvVar: constr(min_length=1) | None = None
```
Pydantic gotcha confirmed harmless: a bare `model` field name does NOT collide with Pydantic v2's `protected_namespaces` (`('model_',)` guards the `model_` prefix only).

**`HttpToolProviderConfig`** — `body` is new, optional, three-typed:
```ts
schemaVersion: "2026-01";
method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
url: string;
headers?: { [k: string]: string };
body?: { [k: string]: unknown } | string | null;   // NEW
timeoutMs?: number;
authEnvVar?: string;
```
```python
schemaVersion: Literal['2026-01']
method: Method                              # Method = Enum(GET, POST, PUT, PATCH, DELETE)
url: AnyUrl
headers: dict[str, str] | None = {}
body: dict[str, Any] | str | None = None    # NEW — `from typing import Any` preserved correctly
timeoutMs: conint(ge=0) | None = 10000
authEnvVar: constr(min_length=1) | None = None
```
No hoisted named type on either side (e.g. no `Body`/`HttpToolProviderBody` class) — the union stays inline everywhere, exactly as design.md §4a-C predicted. `SttProviderConfig` is byte-for-byte unchanged (untouched schema, confirmed by diff).

**`RunRequest`** (`packages/shared-types`) — `flowIr` is new, optional:
```ts
// ...unchanged fields (schemaVersion, flowId, version, sessionId?, input, variables?)...
flowIr?: { [k: string]: unknown };          // NEW
```
```python
# ...unchanged fields...
flowIr: dict[str, Any] | None = Field(None, description='...')   # NEW
```
`RunResult` is untouched (confirmed — not part of this batch's edits).

### Deviations from Design

1. **Ajv `strictTypes` rejected the `body` type array — a real, unpredicted finding, fixed at root cause.** `src/validators.ts` constructs `new Ajv2020({ allErrors: true, strict: true })`. Ajv's strict mode raises `strict mode: use allowUnionTypes to allow union type keyword` for ANY schema using a `type` array (e.g. `["object", "string", "null"]`) unless `allowUnionTypes: true` is explicitly set. This is the first schema in this package to ever use a multi-type `type` array — every prior property used a single `type` string — so the gap never surfaced before. Design.md §4a-C flagged the `body` union as "the only genuinely novel JSON Schema construct in this amendment" and called for verification against the *generators* (codegen); the actual gap turned out to be in the hand-written Ajv *validator* wrapper, one layer below what design anticipated checking. Fixed by adding `allowUnionTypes: true` to the Ajv2020 constructor with an inline comment explaining why. This is NOT a test hack — it is a one-line correction to a real, non-generated validator config so it can express a real, schema-valid construct. The Python `jsonschema` side needed no equivalent change (type arrays are native to `jsonschema` with no strict-mode gate).
2. **Task 1.9's "confirm downstream re-trigger" is honestly partial.** Neither `packages/flow-executor` nor `apps/control-plane-api` depends on `@bot-genesis/provider-contracts` yet in this batch (that workspace-dependency edge is Phase 3 / Phase 8 work, explicitly out of scope here). Both suites were re-run and are green (no regression), and the turbo dependency-graph mechanism itself was verified generically (via `--dry=json`, showing `@bot-genesis/shared-types#codegen` and `@bot-genesis/flow-schema#codegen` correctly appearing as dependencies of `control-plane-api#test` today). The provider-contracts-specific instance of this mechanism will only be exercisable once Phase 3/8 land. Flagging this now so Phase 3/8's implementer does not assume it was already proven end-to-end for provider-contracts specifically.

No other deviations. All codegen output matched design.md §4a and §9 predictions exactly on the schema-generation side.

### Issues Found

None beyond the Ajv `allowUnionTypes` gap above (already fixed, not left open).

### Remaining Tasks (next batches)

- [ ] Phase 3: `flow_executor` — Shared State + Compiler Foundation (needs Phase 1 — now unblocked)
- [ ] Phase 4: Provider Adapters (needs Phase 1 — now unblocked)
- [ ] Phase 5: Node Executors (needs Phase 3 + 4)
- [ ] Phase 6: `executor.py` Wiring + Regression Guard (needs Phase 3 + 5)
- [ ] Phase 7: `apps/runtime-api` real `/run` (needs Phase 2 — now unblocked — + Phase 6)
- [ ] Phase 8: `apps/control-plane-api` Config Validation (independent — parallel-safe)
- [ ] Phase 9: `apps/control-plane-api` Run Proxy (code parallel-safe; e2e needs Phase 7)
- [ ] Phase 10: Cross-Cutting Integration Verification (needs Phases 6, 7, 9)
- [ ] Phase 11: Final Verification — Success Criteria

### Status

12/12 tasks assigned to this batch complete (Phase 1: 1.1-1.9, Phase 2: 2.1-2.3). Ready for the next apply batch (Phase 3 and/or Phase 4, both now unblocked; Phase 8 is also parallel-safe and could run independently).

## Orchestrator Verification (post-batch, independent re-run)

Independently re-verified rather than trusting the sub-agent's self-report:

- Confirmed all 3 provider-contracts schema edits directly in the JSON files (`systemPrompt` optional on LLM; `model` now in TTS's `required` array; `body` typed `["object","string","null"]` on HTTP-tool with the `{{variable}}`-substitution semantics documented inline) and the `flowIr` field on `run-request.schema.json` (with a real, thoughtful docstring explaining why it's a loose object type rather than a cross-package `$ref`, citing scaffold-monorepo's own no-cross-schema-`$ref` constraint).
- Full clean rebuild (wiped `.turbo` + all generated output monorepo-wide): `npx turbo run lint test build --force` → **36/36 green**.
- `uv sync` + `uv run pytest` from root (bare) → **65/65 passed**.
- **Found and fixed one real bug the sub-agent's own verification missed**: `uv run ruff check .` failed — a new test (`test_accepts_request_with_flowir` in `packages/shared-types/tests/test_validators.py`) had a line 103 chars long (limit 100). Fixed by extracting the inline dict literal to a local variable. Re-ran: `ruff check` clean, `ruff format --check` clean, pytest still 65/65 after the fix.
- Confirmed the `allowUnionTypes: true` Ajv fix is real (not a hand-wave) — present in `packages/provider-contracts/src/validators.ts` with an explanatory comment, exactly as reported.

**Lesson for future runtime-mvp batches**: `uv run ruff check .` was NOT part of this batch's own reported verification steps (it ran pytest and the TS-side lint/test/build, but the Python linter check was skipped) — future batches touching Python test files must run `ruff check` explicitly, not just pytest, or a lint violation slips through undetected until the orchestrator's independent pass.

## Batch 2 — Phase 3 (flow_executor state/compiler foundation) + Phase 4 (provider adapters)

### Completed Tasks

- [x] 3.1 Added real deps to `packages/flow-executor/pyproject.toml`: `langgraph>=1.1,<2`, `openai>=2.0,<3`, `httpx>=0.27,<1` (real, not dev-only), plus workspace path deps `provider-contracts`, `observability` (both added to `[tool.uv.sources]` alongside the pre-existing `flow-schema`).
- [x] 3.2 Created `python/flow_executor/state.py` — `NodeTrace` TypedDict, `_last_write_wins`/`_merge_traces` reducers, `FlowState` TypedDict, verbatim per design.md §1.
- [x] 3.3 Created `python/flow_executor/errors.py` — `FlowExecutionError` base (carries `retryable: bool`) + 7 subclasses (`CompilationError`, `NodeExecutionError`, `ProviderNotFoundError`, `MissingSecretError`, `ConfigValidationError`, `UnresolvedVariableError`, `HttpToolError`) + `is_retryable()` helper implementing design's retryability table (`TimeoutError` → always retryable; our own error types → trust their own flag; anything else → default retryable=True, since an adapter's arbitrary exception is exactly what retries exist for).
- [x] 3.4 Created `python/flow_executor/tracing.py` — `flow_span()`/`node_span()` context managers over `observability.get_tracer()`, `log_event()` structured JSON stdout logger. Verified empirically that `get_tracer()` returns a working no-op `NonRecordingSpan` before `init_observability()` is ever called (confirmed `span.set_attribute()` is a safe no-op) — so this module (and every test in this batch) works with zero OTel setup, exactly as design intends.
- [x] 3.5 Created `python/flow_executor/config.py` — `coerce_config(node, ctx, model)` injecting `ctx.schema_version` into the candidate dict before `model.model_validate()`, per design.md §6.
- [x] 3.6 Created `python/flow_executor/compiler.py` — `ExecutionContext` dataclass, `_policies()`, `_make_node_fn()` (per-attempt `asyncio.wait_for` + bounded retry loop, composition order exactly as design's ADR-worthy decision specifies: timeout is per-attempt, inside the retry loop), `compile_flow()` (empty-flow / duplicate-id / reserved-name / unknown-edge-target / no-entry-node guards, in that order). Verified empirically against the actually-installed LangGraph (1.2.10, resolved by `uv sync` from the `>=1.1,<2` pin): `START`/`END` are the literal strings `"__start__"`/`"__end__"`; a cyclic-but-has-an-entry graph compiles fine and only trips `GraphRecursionError` at `.ainvoke()` time under a low `recursion_limit`; a raised exception inside a node function propagates through `.ainvoke()` unwrapped (no LangGraph-specific exception wrapping to account for).
- [x] 3.7 Wrote `tests/test_compiler.py` — 8 tests: linear-flow node/edge counts (via `compiled.get_graph()`), entry/terminal wiring, empty flow, duplicate ids, edge-to-unknown-node, reserved-name collision, no-entry-node (mutual-edge cycle), and the cyclic-downstream-recursion-limit case (3-node cycle with a valid entry, asserting `GraphRecursionError` under `recursion_limit=len(nodes)+1`).
- [x] 3.8 Wrote `tests/test_policies.py` — the exact 2 tests named in the proposal's Success Criteria (`maxRetries:2` → exactly 3 invocations; short-timeout → cancelled at ~50ms not 5s, 1 invocation for `maxRetries=0`), plus one additional test (`test_retryable_failure_followed_by_success_recovers`) proving the loop's success path resumes correctly after a mid-loop retry (fails once, succeeds on attempt 2, final `ExecutionResult`-shaped state is "recovered" with `attempts: 2`, trace `status: "success"`). All three exercise `compile_flow()` + `.ainvoke()` directly against a small test-local `_llm_node_fn` (NOT a real Phase 5 node executor — see Deviations) with a fake adapter injected via `AdapterRegistry`.
- [x] 4.1 Created `adapters/__init__.py` — `LlmAdapter`/`SttAdapter`/`TtsAdapter`/`HttpToolClient` `@runtime_checkable` Protocols, `AdapterRegistry` frozen dataclass (mirrors `ObservabilityHandle`'s DI pattern exactly, as instructed), `DEFAULT_LLM_ADAPTERS`/`DEFAULT_STT_ADAPTERS`/`DEFAULT_TTS_ADAPTERS` registries keyed by `"openai"`. `ChatMessage`/`resolve_secret`/`DEFAULT_OPENAI_KEY_ENV_VAR` re-exported from `_shared.py` (see Deviations).
- [x] 4.2 Created `adapters/openai_llm.py` — `OpenAiLlmAdapter.complete()`, `AsyncOpenAI().chat.completions.create()`, `stream` deliberately not forwarded.
- [x] 4.3 Created `adapters/openai_stt.py` — `OpenAiSttAdapter.transcribe()`, `whisper-1` fallback for optional `config.model`, 3-tuple `(filename, bytes, content_type)` file upload (verified this exact form against the real installed SDK's `FileTypes` union — no temp file needed).
- [x] 4.4 Created `adapters/openai_tts.py` — `OpenAiTtsAdapter.synthesize()`, `config.model` required (no fallback constant), `.aread()` on the binary response (verified against the real installed SDK's `HttpxBinaryResponseContent` — confirmed `.aread()` exists in both openai 2.29.0 and 2.50.0). **Real bug found and fixed**, not merely "verified" — see Deviations.
- [x] 4.5 Created `adapters/http_client.py` — `HttpxToolClient`, injectable `transport: httpx.AsyncBaseTransport | None`, content-type dispatch exactly per design.md §4a-C's table (dict→`json=`, str→`content=` + `text/plain; charset=utf-8` unless author set `Content-Type`, `None`→no body kwarg at all), case-insensitive author-header probe, non-2xx returned as `(status_code, text)` — not raised.
- [x] 4.6 Created `tests/fakes.py` — `FakeLlmAdapter`/`FakeSttAdapter`/`FakeTtsAdapter` (call-counting, `fail_with`/`delay_s` constructor knobs, `await asyncio.sleep` not `time.sleep` so timeouts can actually cancel them) + `make_mock_transport()` wrapping `httpx.MockTransport`. Required a new `tests/conftest.py` — see Deviations.
- [x] 4.7 Wrote `tests/test_adapters.py` — 4 Protocol-conformance tests (`isinstance` against each `@runtime_checkable` Protocol), 3 `resolve_secret` tests (resolves named var, falls back to default name, raises with name-only on missing var), 3 `OpenAiLlmAdapter` arg-shaping tests (model/messages/temperature/max_tokens/top_p forwarded correctly; empty-string fallback when `content` is `None`; `MissingSecretError` when the env var is unset), 2 `OpenAiSttAdapter` tests (whisper-1 fallback; explicit model wins), 1 `OpenAiTtsAdapter` test (required model forwarded, `.aread()` result returned), 5 `HttpxToolClient` MockTransport tests (dict→JSON, str→text/plain, author-header-not-overridden, no-body-for-GET, non-2xx returned not raised). All use `unittest.mock.AsyncMock`/`MagicMock` to stub the OpenAI SDK client — zero real API keys, zero network access, confirmed by running the full suite with `OPENAI_API_KEY` unset except where a test explicitly sets a fake value via `monkeypatch.setenv`.

### Files Changed

| File | Action | What Was Done |
|------|--------|---------------|
| `packages/flow-executor/pyproject.toml` | Modified | +`langgraph`/`openai`/`httpx` deps, +`provider-contracts`/`observability` workspace sources, +`asyncio_mode = "auto"` in `[tool.pytest.ini_options]` |
| `pyproject.toml` (root) | Modified | +`pytest-asyncio>=0.24,<1` to the `dev` dependency-group, +`asyncio_mode = "auto"` to `[tool.pytest.ini_options]` |
| `packages/flow-executor/python/flow_executor/state.py` | New | `NodeTrace`, `_last_write_wins`, `_merge_traces`, `FlowState` |
| `packages/flow-executor/python/flow_executor/errors.py` | New | `FlowExecutionError` hierarchy + `is_retryable()` |
| `packages/flow-executor/python/flow_executor/tracing.py` | New | `flow_span()`, `node_span()`, `log_event()` |
| `packages/flow-executor/python/flow_executor/config.py` | New | `coerce_config()` |
| `packages/flow-executor/python/flow_executor/compiler.py` | New | `ExecutionContext`, `NodeExecutor` Protocol (temporary home — see Deviations), `NODE_EXECUTORS` (empty), `_policies()`, `_make_node_fn()`, `compile_flow()` |
| `packages/flow-executor/python/flow_executor/adapters/__init__.py` | New | Protocols, `AdapterRegistry`, default registries, re-exports |
| `packages/flow-executor/python/flow_executor/adapters/_shared.py` | New | `ChatMessage`, `resolve_secret()`, `DEFAULT_OPENAI_KEY_ENV_VAR` (deviation — see below) |
| `packages/flow-executor/python/flow_executor/adapters/openai_llm.py` | New | `OpenAiLlmAdapter` |
| `packages/flow-executor/python/flow_executor/adapters/openai_stt.py` | New | `OpenAiSttAdapter` |
| `packages/flow-executor/python/flow_executor/adapters/openai_tts.py` | New | `OpenAiTtsAdapter` (includes the `format` default fix — see Deviations) |
| `packages/flow-executor/python/flow_executor/adapters/http_client.py` | New | `HttpxToolClient` |
| `packages/flow-executor/tests/conftest.py` | New | sys.path shim so `tests/fakes.py` is importable as a bare `fakes` module (deviation — see below) |
| `packages/flow-executor/tests/fakes.py` | New | `FakeLlmAdapter`/`FakeSttAdapter`/`FakeTtsAdapter`, `make_mock_transport()` |
| `packages/flow-executor/tests/test_compiler.py` | New | 8 tests, `compile_flow()`/structure/guards |
| `packages/flow-executor/tests/test_policies.py` | New | 3 tests, retry/timeout policy wrapper |
| `packages/flow-executor/tests/test_adapters.py` | New | 18 tests, Protocol-conformance + arg-shaping + MockTransport dispatch |
| `openspec/changes/runtime-mvp/tasks.md` | Modified | Marked 3.1-3.8, 4.1-4.7 complete with inline deviation notes |

### Deviations from Design

1. **`NodeExecutor` Protocol + `NODE_EXECUTORS` dispatch table live in `compiler.py`, not `nodes/__init__.py`, and `NODE_EXECUTORS` is an EMPTY dict in this batch.** design.md §2's `compiler.py` snippet does `from .nodes import NODE_EXECUTORS`, but `nodes/__init__.py` is explicit Phase 5 scope (task 5.1) — out of this batch's assigned scope ("Phase 3 and Phase 4 ONLY, do not touch Phase 5"). Rather than either (a) prematurely creating `nodes/__init__.py` (stepping into Phase 5) or (b) leaving `compiler.py` unimportable, I defined the `NodeExecutor` Protocol and an empty `NODE_EXECUTORS: dict[str, NodeExecutor] = {}` directly in `compiler.py`, with an explicit docstring hand-off note that Phase 5 is expected to re-home the Protocol into `nodes/__init__.py` and repoint `compiler.NODE_EXECUTORS` at that module's real dict. Tests in this batch inject fake entries directly (`compiler.NODE_EXECUTORS["llm"] = fake_fn`) to exercise the compiler/policy wrapper without any real node kind existing yet. **This is the one deviation Phase 5's implementer MUST resolve** — read this note before touching `compiler.py`.
2. **`adapters/_shared.py` is a new internal leaf module** holding `ChatMessage`/`resolve_secret`/`DEFAULT_OPENAI_KEY_ENV_VAR`, re-exported from `adapters/__init__.py`. design.md §5 sketches these as living directly in `adapters/__init__.py`. Splitting them out avoids a circular import: `__init__.py` needs to import the CONCRETE adapter classes (`OpenAiLlmAdapter` etc.) to build `DEFAULT_LLM_ADAPTERS`, and those concrete modules need `resolve_secret`/`ChatMessage` too — a submodule importing back from a still-mid-import `__init__.py` is fragile even though Python technically tolerates it with careful ordering. Public names (`adapters.resolve_secret`, `adapters.ChatMessage`, `adapters.DEFAULT_OPENAI_KEY_ENV_VAR`) are unchanged — pure internal reorganization, verified by `test_adapters.py`'s `TestResolveSecret` class importing from the public `flow_executor.adapters` path.
3. **Real bug found and fixed in `OpenAiTtsAdapter.synthesize()` — not a deviation from design's INTENT, but a correction to design's literal snippet, discovered by running the code, not by inspection.** Design's snippet is `response_format=(config.format.value if config.format else "mp3")`. Empirically (via a real test against the actual generated `TtsProviderConfig`, not assumed): Pydantic v2 does NOT validate field DEFAULTS unless `validate_default=True` is explicitly set on the model (provider-contracts' generated models do not set it — confirmed by reading `model_config = ConfigDict(extra='forbid')`, no `validate_default`). So a `tts` config that OMITS `format` (the common case, since it is optional) leaves `config.format` as the literal Python default `'mp3'` — a bare `str`, never coerced into the `Format` enum — while an EXPLICITLY-passed `format` value genuinely does get validated into a `Format` member. `.value` only exists on the latter, so the design's exact snippet raises `AttributeError: 'str' object has no attribute 'value'` on the single most common case (no `format` specified). Fixed with `getattr(config.format, "value", config.format) or "mp3"`, which handles both shapes uniformly without needing to import the internal `Format` enum class. Caught by `test_synthesize_forwards_required_model_and_reads_via_aread`, which failed with exactly this `AttributeError` before the fix — not a hypothetical, a real red-then-green cycle.
4. **A genuine schema/API mismatch was found and FLAGGED, not silently patched: `TtsProviderConfig.format` accepts `"ogg"`, but the real OpenAI `audio.speech.create` API's `response_format` does NOT accept `"ogg"`** (verified directly against the installed SDK's `AsyncSpeech.create` signature: the real literal set is `mp3, opus, aac, flac, wav, pcm`). A bot author who sets `format: "ogg"` on an `openai`-provider `tts` node would pass control-plane write-path validation (the schema allows it) but get a real 400 from OpenAI at execution time. This is a **provider-contracts schema issue from Phase 1** (already closed/frozen in Batch 1), not something in this batch's scope to fix — flagging it here as a discovered gap for whoever next touches `tts-provider.schema.json`, rather than silently working around it in the adapter (e.g. by rejecting `"ogg"` client-side, which would be an undocumented adapter-level policy exactly of the kind design.md §4a argues against).
5. **`tests/conftest.py` added — a new pattern for this repo.** `tests/test_policies.py` and `tests/test_adapters.py` both need `tests/fakes.py`, and the repo's root `pyproject.toml` pins `--import-mode=importlib` specifically so identically-named `test_*.py` files can coexist across different packages' `tests/` dirs without any `tests/__init__.py` anywhere (see that file's own comment, confirmed by reading it before touching anything). Under `importlib` mode, a package-less test file cannot do a RELATIVE import (`from .fakes import ...` → `ImportError: attempted relative import with no known parent package`) — verified this by hitting it directly, not by inspection. Adding `tests/__init__.py` would fix the relative import but would also make this directory importable as the bare top-level name `tests`, which risks colliding with any OTHER package that also adds a `tests/__init__.py` in a whole-repo pytest run. A `conftest.py`-based `sys.path` insertion sidesteps both problems: conftest.py is always collected first regardless of import mode or invocation directory, so a plain, unprefixed `import fakes`/`from fakes import ...` works identically whether pytest is invoked scoped to `packages/flow-executor` or from the repo root discovering everything. Verified in BOTH invocation styles (see Verification below).
6. **`asyncio_mode = "auto"` was added in TWO places** (root `pyproject.toml` AND `packages/flow-executor/pyproject.toml`'s own `[tool.pytest.ini_options]`) — not redundant. Verified empirically that pytest picks its config file by walking UP from the invocation path and stopping at the FIRST `pyproject.toml` with a `[tool.pytest.ini_options]` table: `uv run pytest packages/flow-executor` (from repo root, with a path argument) resolves `configfile: .../packages/flow-executor/pyproject.toml`, NOT the root one — confirmed directly in pytest's own startup banner. Without the per-package setting, this package's `async def test_...` functions would silently no-op under pytest-asyncio's default STRICT mode (the coroutine object is simply never awaited, so the test "passes" without ever running its body — no error is raised). Root's own setting is separately needed for the "run everything from repo root with no path args" invocation style, which resolves the root file instead. Both were verified to genuinely execute the async tests (not silently skip them) by confirming real assertions — e.g. `fake.calls` counts — actually held after the run, which would be impossible if the coroutine body never ran.

### Issues Found

- The `OpenAiTtsAdapter` bug (Deviation 3) and the `TtsProviderConfig.format`/OpenAI-API mismatch (Deviation 4) above. Both are real, both discovered by running code and reading the actual installed SDK, not by inspection or assumption.

### Verification (this batch's own — thorough, per Batch 1's lesson)

- `uv sync` — resolved and installed `langgraph==1.2.10`, `openai==2.50.0`, `httpx` (already present), `pytest-asyncio==0.26.0`, plus their transitive deps. No conflicts.
- `uv run pytest packages/flow-executor -v` — **35/35 passed** (6 pre-existing stub tests in `test_executor.py`, unmodified and still green; +29 new tests across `test_compiler.py`/`test_policies.py`/`test_adapters.py`).
- `uv run pytest -q` (bare, from repo root, no path args — exercises the ROOT `pyproject.toml` config path specifically) — **94/94 passed**, confirmed via `-v` that all of `test_compiler.py`/`test_policies.py`/`test_adapters.py`'s tests actually ran (not silently skipped by asyncio strict-mode) under this second invocation style too.
- **`uv run ruff check .`** — run explicitly, per the Batch 1 lesson. Found 2 real issues on the first pass (unsorted imports in `test_adapters.py`/`test_policies.py`, one line >100 chars) — fixed via `uv run ruff check --fix .`, re-ran clean: **All checks passed!**
- **`uv run ruff format --check .`** — also run explicitly. Found 4 files needing reformatting (`compiler.py`, `state.py`, `test_adapters.py`, `test_policies.py`) — applied via `uv run ruff format .`, re-ran clean: all 44 files formatted. Re-ran `ruff check .` and both pytest invocations again after formatting to confirm the reformat didn't change behavior — still 35/35 and 94/94 green.
- `npx turbo run lint typecheck test build --filter=@bot-genesis/flow-executor` — **5/5 tasks successful** (codegen dependency for flow-schema cache-hit, flow-executor's own lint/test/build cache-miss-then-green; no `typecheck` task exists for this Python-only package, so turbo skipped it without error, as expected).
- `npx turbo run lint typecheck test build` (whole monorepo, no `--force`) — **36/36 tasks successful**, confirming zero regressions in any other package/app (`control-plane-api`: 58/58 Jest; `studio-web`: production build green; `standalone-runtime`: 2/2 pytest; `runtime-api`: 7/7 pytest including the untouched `test_regression_single_executor.py` identity guard).

### Remaining Tasks (next batches)

- [ ] Phase 5: Node Executors (needs Phase 3 + 4 — now unblocked). **MUST read Deviation 1 above first** — `compiler.NODE_EXECUTORS` is currently an empty dict defined in `compiler.py` itself; Phase 5 is expected to create `nodes/__init__.py` with the real Protocol + populated dispatch table and repoint `compiler.py`'s import accordingly.
- [ ] Phase 6: `executor.py` Wiring + Regression Guard (needs Phase 3 + 5)
- [ ] Phase 7: `apps/runtime-api` real `/run` (needs Phase 2 + Phase 6)
- [ ] Phase 8: `apps/control-plane-api` Config Validation (independent — parallel-safe)
- [ ] Phase 9: `apps/control-plane-api` Run Proxy (code parallel-safe; e2e needs Phase 7)
- [ ] Phase 10: Cross-Cutting Integration Verification (needs Phases 6, 7, 9)
- [ ] Phase 11: Final Verification — Success Criteria

### Status

15/15 tasks assigned to this batch complete (Phase 3: 3.1-3.8, Phase 4: 4.1-4.7). Ready for the next apply batch (Phase 5 — Node Executors — is the natural next step now that both its dependencies, Phase 3 and Phase 4, are unblocked; Phase 8 remains independently parallel-safe).

## Orchestrator Verification (post-batch, independent re-run)

Full independent re-run, applying Batch 1's lesson (explicitly run ruff, not just pytest):

- `uv sync` clean. `uv run pytest -q` from root → **94/94 passed** (up from 65, the +29 new flow-executor tests included) — exact match.
- `uv run ruff check .` → clean. `uv run ruff format --check .` → clean (44 files).
- Ran `packages/flow-executor/tests/test_policies.py` individually to confirm the retry-count assertion genuinely exercises the exact-N+1-invocations behavior, not just a loosely-worded test name: `test_max_retries_produces_exactly_n_plus_one_invocations` — **passed**, along with the timeout-trips and retryable-recovery cases (3/3).
- Confirmed the `OpenAiTtsAdapter` format-handling bug fix is real: `getattr(config.format, "value", config.format) or "mp3"` replaces the design snippet's `config.format.value if config.format else "mp3"`, which would have raised `AttributeError` on the common case (format omitted) since Pydantic v2 doesn't coerce field defaults through enum validation.
- Full clean monorepo rebuild (wiped `.turbo` + all generated output): `npx turbo run lint typecheck test build --force` → **36/36 green**.

No bugs found by this pass — Batch 2's own verification (including the explicit ruff run this time) held up completely. Proceeding straight to Batch 3 (Phase 5-6: node executors + executor.py real wiring) per "todo de largo."

## Batch 3 — Phase 5 (Node Executors) + Phase 6 (`executor.py` Wiring + Regression Guard)

### Completed Tasks

- [x] 5.1 Created `nodes/__init__.py` — real home for the `NodeExecutor` Protocol + populated `NODE_EXECUTORS` dispatch table (all 6 kinds). **Re-homed exactly per Batch 2's explicit hand-off note**: `compiler.py` no longer defines `NodeExecutor`/`NODE_EXECUTORS` locally; it now does `from .nodes import NODE_EXECUTORS`. Verified empirically that `compiler.NODE_EXECUTORS is nodes.NODE_EXECUTORS` (`True`) — the SAME dict object, so no test file needed to change its `compiler.NODE_EXECUTORS[...]` access pattern.
- [x] 5.2 Created `nodes/chat_input.py` — `execute_chat_input()`, pure state seed, no provider.
- [x] 5.3 Created `nodes/chat_output.py` — `execute_chat_output()`, identity passthrough.
- [x] 5.4 Created `nodes/llm.py` — `execute_llm()`: `coerce_config(LlmProviderConfig)`, provider lookup (`ProviderNotFoundError` non-retryable on miss), `systemPrompt`-conditional `[system, user]`/`[user]` message assembly (§4a-A), `adapter.complete()`.
- [x] 5.5 Created `nodes/stt.py` — `execute_stt()`: non-retryable `ConfigValidationError` when `state["input_audio"] is None` (always true via `/run` today, by design), else provider lookup + `adapter.transcribe()`.
- [x] 5.6 Created `nodes/tts.py` — `execute_tts()`: `coerce_config(TtsProviderConfig)` (model REQUIRED per §4a-B, verified rejecting a model-less config), provider lookup, `adapter.synthesize()`, writes `audio` only (return dict has NO `current_text` key — verified a downstream node would see the untouched text).
- [x] 5.7 Created `nodes/http_tool.py` — `execute_http_tool()`: `coerce_config(HttpToolProviderConfig)`, GET+body coherence check (non-retryable `ConfigValidationError`), `{{variable}}` substitution across `url`/`headers`/`body` via `resolve_placeholders()`/`resolve_body()` (recursive dict/list walk, keys untouched, unresolved placeholder → non-retryable `UnresolvedVariableError`), `Authorization: Bearer <value>` header injection from `authEnvVar` via the existing `resolve_secret()`, dispatch through `ctx.adapters.http.call()`, non-2xx → retryable `HttpToolError`. **Real bug found and fixed, not merely verified against design's snippet** — see Deviations below (the `AnyUrl` percent-encoding gotcha).
- [x] 5.8 Wrote one test file per node kind — `test_nodes_chat_input.py` (1 test), `test_nodes_chat_output.py` (1), `test_nodes_llm.py` (4: system+user assembly, user-only, unknown-provider non-retryable, adapter-exception propagates undecorated), `test_nodes_stt.py` (3: real transcription via fake, missing-audio non-retryable, unknown-provider non-retryable), `test_nodes_tts.py` (3: synthesize + `current_text` untouched, missing-`model` non-retryable, unknown-provider non-retryable), `test_nodes_http_tool.py` (12: `resolve_placeholders`/`resolve_body` unit cases — nested dict/list, unresolved-placeholder non-retryable, non-string passthrough — plus `execute_http_tool` integration cases: GET+null-body, GET+body non-retryable rejection, non-2xx retryable, `authEnvVar` → `Authorization` header, and the full url/headers/body substitution + `AnyUrl` regression case). **24 new tests, all passing.**

### Completed Tasks (Phase 6)

- [x] 6.1 Rewrote `python/flow_executor/executor.py` for real: removed the stub docstring and unconditional `NotImplementedError`; added `aexecute()` (builds `ExecutionContext` via `_policies(flow_ir)`, opens `flow_span` BEFORE `compile_flow()` so a `CompilationError` still yields a real `trace_id`, drives the compiled graph with `.ainvoke()` under `recursion_limit=len(flow_ir.nodes)+1`, single `except Exception` → `ExecutionResult(status="error", ...)` — the error-as-value contract, verified never to leak an exception for a schema-valid `FlowIr`) and `execute()` (sync wrapper via `_run_blocking()`, exactly per design's snippet: `asyncio.run()` on the common no-running-loop path, `contextvars.copy_context()` + a private `ThreadPoolExecutor` fallback for the already-in-a-loop case). **Deviation from design's illustrative pseudocode, matching design's OWN literal `executor.py` code snippet instead**: `execute(flow_ir: FlowIr, **kwargs: Any)` forwards to `aexecute()`'s real keyword-only parameters, rather than repeating the keyword-only signature verbatim on `execute()` itself — this is not a deviation from design at all, it is design.md §3's actual `execute()` snippet (the fully-spelled-out keyword-only version appears earlier in the same doc purely for exposition of the *decision*, not as the literal implementation).
- [x] 6.2 Updated `python/flow_executor/__init__.py`: now exports `aexecute`, `AdapterRegistry`, `HttpToolClient`, `LlmAdapter`, `SttAdapter`, `TtsAdapter`, `ExecutionResult`, `execute` (`__all__` fully re-authored; old stub-only `["ExecutionResult", "execute"]` gone).
- [x] 6.3 Rewrote `tests/test_executor.py` — replaced every stub-era assertion. New coverage: `TestRegressionGuardRealExecutionReplacesTheStub` (a `chat_input → chat_output` flow, no LLM, executes successfully — proves the old unconditional-`NotImplementedError` behavior is genuinely gone); `TestSuccessCase` (`chat_input → llm → chat_output` via a fake adapter); `TestErrorAsValueNeverRaises` — one test EACH for: adapter failure, HTTP-tool failure (via a `MockTransport` 500 handler), unknown node type, unknown provider, timeout (short `timeoutMs` against a 5s-delay fake, asserts `elapsed < 1.0`), plus one extra for a `CompilationError` (empty flow) still yielding a populated `trace_id` — every one asserts `result.trace_id is not None` and none lets an exception escape `execute()`; `TestPublicApiSurface` (updated `__all__` assertion, the load-bearing "still accepts `flow_ir` positionally" signature check, `ExecutionResult` field defaults/shape, and the non-`FlowIr`-argument `AttributeError` case). **13 tests, all passing** (up from the stub era's 6).
- [x] 6.4 Confirmed `apps/runtime-api/tests/test_regression_single_executor.py` stays green, completely UNMODIFIED — verified via `git diff`-equivalent (file untouched) and a direct pytest run; the identity guard (`execute_via_runtime_api is execute_via_standalone_runtime is flow_executor.execute`) still holds against the REAL `execute()`, proving Phase 6 did not break the ADR-0002 cross-app identity property even though the function body is now fully real.
- [x] 6.5 Wrote `tests/test_tracing.py` — `test_one_root_span_and_one_child_span_per_executed_node` (3-node `chat_input→llm→chat_output` flow: asserts exactly 1 `flow.execute` root span + exactly 3 `flow.node` child spans, one per `flow.node_id`, and `result.trace_id == format(root.context.trace_id, "032x")`, with every child sharing the root's trace id) and `test_secret_value_never_appears_in_a_span_attribute_or_log` (a sentinel env-var VALUE, referenced by name via `apiKeyEnvVar`, asserted absent from every exported span attribute and every captured log record — ADR-0009 secret hygiene). **Real, empirically-discovered test-infrastructure bug found and fixed, not merely written against design's illustrative snippet** — see Deviations.

### Files Changed

| File | Action | What Was Done |
|------|--------|---------------|
| `packages/flow-executor/python/flow_executor/nodes/__init__.py` | New | `NodeExecutor` Protocol (re-homed from `compiler.py`), `NODE_EXECUTORS` dispatch table (6 real entries) |
| `packages/flow-executor/python/flow_executor/nodes/chat_input.py` | New | `execute_chat_input()` |
| `packages/flow-executor/python/flow_executor/nodes/chat_output.py` | New | `execute_chat_output()` |
| `packages/flow-executor/python/flow_executor/nodes/llm.py` | New | `execute_llm()` |
| `packages/flow-executor/python/flow_executor/nodes/stt.py` | New | `execute_stt()` |
| `packages/flow-executor/python/flow_executor/nodes/tts.py` | New | `execute_tts()` |
| `packages/flow-executor/python/flow_executor/nodes/http_tool.py` | New | `execute_http_tool()`, `resolve_placeholders()`, `resolve_body()` — includes the `AnyUrl`-gotcha fix (substitutes against raw `node.config["url"]`, never `str(config.url)`) |
| `packages/flow-executor/python/flow_executor/compiler.py` | Modified | Removed the local `NodeExecutor` Protocol + empty `NODE_EXECUTORS` placeholder; now `from .nodes import NODE_EXECUTORS`. Dropped the now-unused `Protocol` import. |
| `packages/flow-executor/python/flow_executor/executor.py` | Rewritten | Real `aexecute()`/`execute()`; stub docstring and `NotImplementedError` removed entirely |
| `packages/flow-executor/python/flow_executor/__init__.py` | Modified | Exports the real engine surface: `aexecute`, `AdapterRegistry`, `HttpToolClient`, `LlmAdapter`, `SttAdapter`, `TtsAdapter`, `ExecutionResult`, `execute` |
| `packages/flow-executor/tests/test_nodes_chat_input.py` | New | 1 test |
| `packages/flow-executor/tests/test_nodes_chat_output.py` | New | 1 test |
| `packages/flow-executor/tests/test_nodes_llm.py` | New | 4 tests |
| `packages/flow-executor/tests/test_nodes_stt.py` | New | 3 tests |
| `packages/flow-executor/tests/test_nodes_tts.py` | New | 3 tests |
| `packages/flow-executor/tests/test_nodes_http_tool.py` | New | 12 tests (incl. the `AnyUrl` regression case) |
| `packages/flow-executor/tests/test_executor.py` | Rewritten | 13 tests replacing the 6 stub-era ones |
| `packages/flow-executor/tests/test_tracing.py` | New | 2 tests + the order-independent span-capture helper (`_capture_flow_executor_spans`/`_flush`) |
| `packages/flow-executor/tests/test_policies.py` | Modified (bugfix) | Replaced the destructive `compiler.NODE_EXECUTORS.pop("llm", None)` cleanup with a save-and-restore `_override_node_executor()` context manager — see Deviations |
| `packages/observability/tests/test_observability.py` | Modified (bugfix) | Made `test_init_observability_starts_a_real_sdk_and_records_spans` order-independent against OTel's global-singleton `TracerProvider` — see Deviations |
| `openspec/changes/runtime-mvp/tasks.md` | Modified | Marked 5.1-5.8, 6.1-6.5 complete with inline deviation notes |

### Deviations from Design

1. **Real bug found and fixed: `pydantic.AnyUrl` silently mangles `{{variable}}` placeholders in a URL PATH segment.** Design's `http_tool` snippets never show the literal line that reads `config.url` for substitution purposes, but the natural reading (`resolve_placeholders(str(config.url), scope, where="url")`) is wrong. Verified empirically: `AnyUrl` re-serializes `"https://api.example.com/{{id}}/x"` as `"https://api.example.com/%7B%7Bid%7D%7D/x"` — it percent-encodes `{`/`}` in the PATH component specifically, but NOT in the host, query string, or fragment (confirmed inconsistency via direct experiment). Since `_PLACEHOLDER`'s regex looks for literal `{{name}}`, a mangled path segment silently fails to match — no `UnresolvedVariableError`, no error at all — and the literal `%7B%7Bid%7D%7D` string would be sent to the target server. This is exactly the kind of silent-failure this codebase's design explicitly argues against ("an unresolved placeholder is a non-retryable error, never a silent empty/wrong value"). **Fix**: `execute_http_tool()` substitutes against `node.config["url"]` (the raw, pre-Pydantic, author-authored string — guaranteed present since `url` is a required field and `coerce_config` already succeeded), never against the re-serialized `config.url`. `config.url` itself is still used implicitly via `coerce_config`'s validation (confirms the shape is a syntactically valid URL) but its re-serialized string form is never the substitution source. Regression-tested directly in `test_nodes_http_tool.py::TestExecuteHttpTool::test_variable_substitution_applies_to_url_headers_and_body`, which asserts the exact mangled-vs-correct distinction found during this batch.
2. **Real bug found and fixed: `test_policies.py`'s `compiler.NODE_EXECUTORS.pop("llm", None)` cleanup became destructive once Phase 5 populated real entries.** In Batch 2, `NODE_EXECUTORS` started empty, so "set an override, then `.pop()` it back out" correctly returned the dict to its prior (empty) state. Once Phase 5 populated `NODE_EXECUTORS["llm"]` with the REAL `execute_llm` — and since `compiler.NODE_EXECUTORS` is an IMPORTED NAME bound to the exact same dict object as `nodes.NODE_EXECUTORS` — the same `.pop("llm", None)` cleanup PERMANENTLY DELETES the real entry for the rest of the pytest session instead of restoring it, silently breaking any later test (in this file or any other, in the same session) that executes an `llm` node. Verified this exact failure mode directly (`compiler.NODE_EXECUTORS.get('llm')` returns `None` after the old cleanup pattern, when it previously held the real function). **Fix**: added `_override_node_executor()`, a context manager that saves whatever was previously registered (the real executor, for any of the 6 known kinds) and restores THAT specific value in `finally`, rather than assuming "absent" is the correct prior state. Applied to all 3 test functions in `test_policies.py` that override `"llm"`. `test_compiler.py`'s `"fake"` override needed no change (that key never collides with a real kind).
3. **Real bug found and fixed: OpenTelemetry's global `TracerProvider` is a process-wide singleton, and this broke a PRE-EXISTING, previously-passing test in a different package (`packages/observability`) once my new test ran earlier in the same pytest session.** Verified empirically: `opentelemetry.trace.set_tracer_provider()` silently no-ops (logs a warning, registers nothing) after the FIRST real call anywhere in the process — and `flow_executor.tracing`'s module-level `_tracer` (resolved once at import time) does not re-delegate to a later provider even if the global is forcibly reset via the private `_TRACER_PROVIDER`/`_TRACER_PROVIDER_SET_ONCE` internals (tested directly: a reset-and-reregister cycle changes what `get_tracer_provider()` returns going forward, but an ALREADY-created/resolved tracer object stays bound to whichever provider was active the first time it resolved). In a whole-monorepo `pytest -q` run, `packages/flow-executor`'s tests collect alphabetically before `packages/observability`'s (`f` < `o`), so my new `test_tracing.py` claims the singleton first, and `packages/observability/tests/test_observability.py::test_init_observability_starts_a_real_sdk_and_records_spans` (which assumed it would always be first) then silently received zero spans and failed. **This is a genuine regression this batch introduced, and it is fixed, not just documented**: (a) `test_tracing.py`'s `_capture_flow_executor_spans()` helper detects whether a real SDK `TracerProvider` is already the global singleton and, if so, attaches a fresh `SimpleSpanProcessor` directly to THAT existing provider instead of calling `init_observability()` again (which would no-op); a companion `_flush()` helper forces the batch processor to export before spans are read on the "first-ever registration" path (`SimpleSpanProcessor` needs no flush — it exports synchronously). (b) The SAME fix pattern was applied to `packages/observability/tests/test_observability.py`'s own span-recording test, making it order-independent too — a test-only change, no production code touched. Verified by deliberately running `packages/observability`'s suite BEFORE `packages/flow-executor`'s in one pytest invocation (forcing the fallback branch) and confirming both pass, in both possible orderings.
4. **Expected, anticipated regression — NOT a bug, NOT silently left broken, explicitly out of THIS batch's scope**: `apps/runtime-api/tests/test_run.py` (2 of 3 tests) and `apps/standalone-runtime/tests/test_entrypoint.py` (1 of 2 tests) now FAIL, because both apps' current code (`run.py`'s `RunService.run()`, `entrypoint.py`'s `run_standalone()`) and their existing tests still assume the STUB's unconditional `NotImplementedError` contract — which Phase 6 correctly removed. `tasks.md`'s own Dependency Notes state this explicitly: "Phase 6 blocks Phase 7 (needs real `execute()`)" and Phase 7's tasks 7.1/7.3/7.5 are EXACTLY "rewrite `run.py`" / "rewrite `test_run.py`'s 3 `501`-asserting tests" / "replace the `NotImplementedError` case in `test_entrypoint.py`". This batch's instructions explicitly say Phase 7 is out of scope ("Do not touch Phase 7 onward") — so these two apps' code and tests are INTENTIONALLY left exactly as they were, and the resulting failures are the anticipated, documented consequence, not an unexpected blocker. Confirmed isolated to exactly these 2 package-level `test` tasks via `npx turbo run lint typecheck test build --continue` (34/36 tasks green; the only 2 failures are `@bot-genesis/runtime-api#test` and `@bot-genesis/standalone-runtime#test`).

### Issues Found

None beyond the 3 real bugs above (all fixed) and the 1 expected, out-of-scope Phase 7 dependency (documented, not fixed — by explicit instruction).

### Verification (thorough — per the standing Batch 1 lesson: explicitly run ruff, not just pytest)

- `uv sync` from repo root — clean, no changes needed.
- `uv run pytest packages/flow-executor -v` — **68/68 passed** (up from Batch 2's 35: +24 node-executor tests, +13 replacing the 6 stub-era `test_executor.py` tests net +7, +2 tracing tests; 35 + 24 + 7 + 2 = 68).
- `uv run pytest -q` (bare, from repo root) — **124/124 passed** for every package/app EXCEPT the 2 explicitly-expected, out-of-scope Phase 7 failures in `apps/runtime-api` and `apps/standalone-runtime` (3 individual test functions across those 2 files) — confirmed identical failure set on a second run, and confirmed each failure's root cause is exactly "stub-era test/code vs. real `execute()`", not a new defect.
- `uv run ruff check .` (whole repo) — **All checks passed!**
- `uv run ruff format --check .` (whole repo) — **58 files already formatted** (ran `ruff format` once during this batch to fix 5 files it flagged post-hoc — `nodes/http_tool.py`, `nodes/llm.py`, `nodes/stt.py`, `nodes/tts.py`, `tests/test_tracing.py` — then re-verified clean).
- `npx turbo run lint typecheck test build --filter=@bot-genesis/flow-executor` — **5/5 tasks successful**, 68/68 pytest passing inside the turbo-orchestrated run too.
- `npx turbo run lint typecheck test build --continue` (whole monorepo) — **34/36 tasks successful**. The only 2 failures are `@bot-genesis/runtime-api#test` and `@bot-genesis/standalone-runtime#test` — precisely the anticipated Phase 7 dependency (Deviation 4 above), not a new regression. Every other package/app (including `provider-contracts`, `shared-types`, `flow-schema`, `control-plane-api`, `studio-web`'s production build, `node-definitions`, `observability`) is green.
- Manually smoke-tested 3 real end-to-end flows directly against the installed code (not just pytest) before writing the formal test suites: (a) `chat_input → chat_output` (no LLM) returns the input text verbatim with 2 populated node traces; (b) `chat_input → llm → chat_output` with a `systemPrompt` set correctly assembles `[system, user]` messages via a fake adapter; (c) an `http_tool` node with `{{userId}}` in the URL PATH and `{{text}}` in the body correctly resolves both against a `MockTransport`, proving the `AnyUrl` gotcha fix works end-to-end, not just at the unit level.

### Remaining Tasks (next batches)

- [ ] Phase 7: `apps/runtime-api` — Real `/run` (needs Phase 2 + Phase 6 — Phase 6 now done, Phase 7 is unblocked). **MUST read Deviation 4 above first** — `apps/runtime-api/tests/test_run.py` (2 tests) and `apps/standalone-runtime/tests/test_entrypoint.py` (1 test) are currently RED against the real `execute()`; task 7.1/7.3/7.5 are exactly the fix (rewrite `run.py`'s `RunService.run()` to build a real `FlowIr` from `request.flowIr` and call `execute()` for real; rewrite the 3 `501`-asserting tests into `400`/`200`-success/`200`-error cases; replace `test_entrypoint.py`'s `NotImplementedError` assertion).
- [ ] Phase 8: `apps/control-plane-api` — Config Validation (independent — parallel-safe, unblocked since Phase 1)
- [ ] Phase 9: `apps/control-plane-api` — Run Proxy (code parallel-safe; e2e needs Phase 7)
- [ ] Phase 10: Cross-Cutting Integration Verification (needs Phases 6, 7, 9 — Phase 6 done)
- [ ] Phase 11: Final Verification — Success Criteria

### Status

13/13 tasks assigned to this batch complete (Phase 5: 5.1-5.8, Phase 6: 6.1-6.5). Ready for the next apply batch — Phase 7 is the natural next step (now unblocked, and its own tests are the immediate, expected next fix); Phase 8 remains independently parallel-safe.

## Orchestrator Verification (post-batch, independent re-run)

Independently re-verified — this is the batch where the engine genuinely starts working end-to-end, so extra scrutiny:

- `uv sync` + `uv run pytest -q` from root → **124 passed, 3 failed** — exact match to the batch's own count, and confirmed the 3 failures are precisely `apps/runtime-api/tests/test_run.py` (×2) and `apps/standalone-runtime/tests/test_entrypoint.py` (×1), both asserting the OLD stub's `NotImplementedError`/501 behavior — i.e., they fail because the engine now genuinely WORKS, not because something is broken. Correctly out of this batch's scope (Phase 7 fixes them).
- `uv run ruff check .` / `ruff format --check .` → clean (58 files) — explicit run, per the standing lesson.
- All 3 claimed bug fixes verified real in the actual source: (1) `nodes/http_tool.py` substitutes `{{variable}}` placeholders against the raw `node.config["url"]` string, not `str(config.url)` (Pydantic's `AnyUrl` percent-encodes `{{`/`}}` on re-serialization, which would have silently broken the most common substitution case); (2) `tests/test_policies.py`'s `_override_node_executor()` context manager saves/restores `compiler.NODE_EXECUTORS[node_type]` instead of the original destructive `.pop()`, which would have permanently deleted the real `llm` executor for the rest of the pytest session once Phase 5 populated it; (3) `packages/observability/tests/test_observability.py` now checks for an existing global `TracerProvider` via `get_tracer_provider()` before attaching a fresh one, fixing a real test-order-dependent OTel singleton conflict introduced by the new tracing tests.
- Full clean monorepo rebuild (wiped `.turbo` + all generated output): `npx turbo run lint typecheck test build --continue` → **34/36 successful**, with the failing 2 tasks being exactly `@bot-genesis/runtime-api#test` and `@bot-genesis/standalone-runtime#test` — matching the batch's own report precisely.

All claims held up exactly. This is the batch where `flow_executor.execute()` genuinely stopped being a stub — confirmed for real, not just by reading the diff. Proceeding straight to Batch 4 (Phase 7: `apps/runtime-api` real `/run`) per "todo de largo" — this batch should also fix the 2 now-stale test files.

## Batch 4 — Phase 7 (`apps/runtime-api` — Real `/run`)

### Completed Tasks

- [x] 7.1 Rewrote `apps/runtime-api/app/api/run.py` for real: removed the stub docstring/placeholder-`FlowIr`/`NotImplementedError`-catching `RunService.run()`. New `RunService.run(request, headers)`: `400` if `request.flowIr is None` (never a silent empty-flow placeholder); gate-validates the raw dict via `flow_schema.validate_flow_ir()` (`400` + errors list if invalid); `FlowIr.model_validate(validation.data)`; extracts the caller's W3C `traceparent` via `otel_context.attach(extract(headers))`/`detach()` so `flow.execute`'s root span becomes a child of the caller's span; calls the real `execute()`; maps `ExecutionResult → RunResult` 1:1 (`status`, `output.text`, `error`, `trace_id → traceId`). `@router.post("/run", response_model=RunResult)` — the explicit `status_code=status.HTTP_501_NOT_IMPLEMENTED` is gone entirely, so FastAPI's default `200` applies to both success AND `status="error"` bodies, per specs/run-endpoint's "Error-Status Semantics".
- [x] 7.2 Rewrote `apps/runtime-api/app/main.py`: added an `@asynccontextmanager async def lifespan(app)` that calls `init_observability(service_name="runtime-api", service_version="0.1.0")` on startup and `handle.shutdown()` in the `finally` block on teardown, wired via `FastAPI(..., lifespan=lifespan)`. Dropped every "stub"/`NotImplementedError` reference from the module docstring and the `FastAPI(description=...)` string.
- [x] 7.3 Rewrote `apps/runtime-api/tests/test_run.py`'s 3 stale `501`-asserting tests into 10 real tests (see Files Changed for the full breakdown): `400` without `flowIr`, `400` with a schema-invalid `flowIr`, `200 + status="success"` with a real `traceId` and the fake adapter's call count asserted, session-id echo, session-id auto-generation, and a `TestErrorStatusSemanticsNeverA500Or501` class with one test EACH for adapter failure / unknown node type / unknown provider / timeout — every one of the proposal's named `/run`-level failure modes, all asserting `200` (never `500`/`501`).
- [x] 7.4 Added `apps/runtime-api/tests/test_identical_execution.py` — the ADR-0002 cross-app identical-execution test named as an explicit Success Criterion. Executes the SAME `chat_input → llm → chat_output` flow (same flow dict, an equivalent fake adapter configured with the same canned response) two ways: (1) directly through `standalone_runtime.entrypoint.execute` — the exact function object `run_standalone()` calls internally, already proven identical to `apps/runtime-api`'s own `execute` by `test_regression_single_executor.py`'s pre-existing identity guard — and (2) through `/run`'s real HTTP surface (via `TestClient`, with `override_adapters` injecting the fake through the `get_run_service` dependency-override seam). Asserts `status`/`output.text` are byte-identical between the two paths; `trace_id`/`session_id` are deliberately NOT compared (per-execution, not part of the guarantee under test).
- [x] 7.5 Rewrote `apps/standalone-runtime/tests/test_entrypoint.py`'s 1 stale `NotImplementedError`-asserting test: `run_standalone()` now genuinely executes a real `chat_input → chat_output` flow (no LLM, no adapter, no API key needed — mirrors flow-executor's own `TestRegressionGuardRealExecutionReplacesTheStub` pattern) and returns `None` (its unchanged, pre-existing contract — it discards the `ExecutionResult`, a documented open question deferred to Épica 6, not something this batch changes). **Verified, not assumed, that `entrypoint.py` needed ZERO source changes**: read the file before writing the test; `run_standalone()` already called `execute(flow_ir)` as a bare positional call with no stub-specific `except NotImplementedError` wrapper, which is exactly what lets it inherit the real engine for free per ADR-0002. Confirmed no diff exists in that file (no Edit/Write tool call ever touched it this batch).

### Files Changed

| File | Action | What Was Done |
|------|--------|---------------|
| `apps/runtime-api/app/api/run.py` | Rewritten | Real `RunService.run()`: `flowIr` required (400 if absent/invalid via `validate_flow_ir`), `traceparent` extraction/attach, real `execute()` call, `ExecutionResult → RunResult` mapping; `501` status code removed. `RunService.__init__(adapters: AdapterRegistry | None = None)` — see Deviations. |
| `apps/runtime-api/app/main.py` | Modified | `lifespan` context manager calling `init_observability()`/`handle.shutdown()`; "stub" language removed from module docstring + `FastAPI(description=...)`. |
| `apps/runtime-api/tests/conftest.py` | New | sys.path shim so `tests/run_test_fakes.py` is importable as a bare `run_test_fakes` module (same pattern as `packages/flow-executor/tests/conftest.py`, deliberately renamed to avoid a `sys.modules` collision — see Deviations). |
| `apps/runtime-api/tests/run_test_fakes.py` | New | `FakeLlmAdapter` (call-counting, `fail_with`/`delay_s`), `override_adapters()` (FastAPI `dependency_overrides` context manager), `chat_llm_flow_ir()` (shared flow-dict builder). |
| `apps/runtime-api/tests/test_run.py` | Rewritten | 3 stub-era `501` tests → 10 real tests (400×2, success+traceId, session-id echo/auto-gen, `TestErrorStatusSemanticsNeverA500Or501`×4). |
| `apps/runtime-api/tests/test_identical_execution.py` | New | ADR-0002 cross-app identical-execution test (1 test). |
| `apps/standalone-runtime/tests/test_entrypoint.py` | Rewritten | 1 stale `NotImplementedError` test → real-execution test; `entrypoint.py` itself untouched (verified). |
| `openspec/changes/runtime-mvp/tasks.md` | Modified | Marked 7.1-7.5 complete with inline deviation notes. |

### Deviations from Design

1. **`RunService` grew an `adapters: AdapterRegistry | None = None` constructor parameter — not shown in design.md §10's literal `RunService.run()` snippet.** Design's own commentary (§13's "The ADR-0002 identical-execution test") explicitly names `override_adapters` as "a FastAPI `dependency_overrides` seam on `get_run_service` — the same DI seam the current stub already exposes, used for its intended purpose rather than invented here." The stub-era `get_run_service`/`Depends()` wiring already made `RunService` swappable; giving `RunService` itself a constructor-level DI hook (mirroring `AdapterRegistry`'s and `init_observability(trace_exporter=...)`'s own established pattern in this exact codebase) is the natural, minimal way to make that pre-existing seam actually useful for injecting a fake adapter registry. `RunService.run()`'s logic is otherwise identical to design's literal snippet — same validation order, same `HTTPException` shapes, same `execute()` call site.
2. **`tests/run_test_fakes.py` is named to deliberately avoid a real, verified `sys.modules` collision, not `fakes.py` as the more obvious name.** `packages/flow-executor/tests/conftest.py` already inserts its OWN `tests/` directory onto `sys.path` and defines a module also named `fakes` via an identical shim. In a whole-repo `uv run pytest` invocation (exactly what CI and this batch's own verification both do), BOTH directories land on `sys.path` in the same process; a same-named `fakes` module here would silently resolve to whichever one Python's import machinery cached first in `sys.modules`, shadowing the other. Confirmed this is a real risk (not hypothetical) by reading `packages/flow-executor/tests/conftest.py`'s own docstring, which documents the exact mechanism this batch's file must avoid colliding with. `run_test_fakes.py` sidesteps it entirely with a distinct name.
3. **`RunService.run()`'s `HTTPException(status_code=400, detail=...)` for a schema-invalid `flowIr` (task 7.1's second 400 case) is an ADDITION beyond design's literal snippet**, which only shows the `flowIr is None` 400 case inline before immediately calling `validate_flow_ir()`. Design's own prose (§9's "Decision: `RunRequest.flowIr` is typed as a generic object... the runtime re-validates it with `flow_schema.validate_flow_ir()` on ingress") makes clear this gate-validation is required; the literal code snippet in §10 was abbreviated for exposition. Both branches are implemented, tested (`test_run_endpoint_rejects_a_request_with_an_invalid_flow_ir`), and match the pattern already established by every other Ajv/jsonschema gate-validation seam in this repo.
4. **`main.py`'s `init_observability()` call is verified to run ONLY against a real `uvicorn` process, never during `pytest`** — a real, empirically-checked property, not an assumption. `apps/runtime-api/tests/*.py`'s existing pattern (module-level `client = TestClient(app)`, no `with`-block) does NOT trigger ASGI lifespan startup/shutdown events — confirmed by a direct, isolated experiment (a toy FastAPI app + `@asynccontextmanager` lifespan + `TestClient(app).get(...)` with no context-manager entry: the lifespan's `yield`-preceding code never ran). This is harmless for every test in this batch and prior batches: `flow_executor.tracing`'s span helpers work correctly against OTel's documented no-op tracer before any real `TracerProvider` is registered (established empirically in Batch 2's Deviation on `get_tracer()`), so `traceId` is still populated and non-null in every test that asserts it. Flagging this explicitly because a future reader might assume `init_observability()` "running in tests" is what makes `traceId` assertions pass — it is not; the no-op tracer's own `get_span_context().trace_id` (a real, valid — if unexported — 128-bit id) is what makes it work.

### Issues Found

None beyond the 4 documented deviations above (all either intentional, minimal DI extensions consistent with the codebase's own established patterns, or verified-harmless properties of the test setup — none are bugs).

### Verification (thorough — per the standing Batch 1 lesson: explicitly run ruff, not just pytest)

- `uv sync` — clean, no changes needed.
- `uv run pytest apps/runtime-api -v` — **15/15 passed** (up from the stub-era 3, all previously-failing tests now pass for the right reason — the engine genuinely works).
- `uv run pytest apps/standalone-runtime -v` — **2/2 passed** (the 1 previously-failing test now passes; `entrypoint.py` itself confirmed untouched).
- `uv run pytest -q` (bare, from repo root, no path args) — **135 passed, 0 failed** — confirming the 3 previously-documented, anticipated Batch-3 failures are gone and nothing else regressed.
- `uv run ruff check .` (whole repo) — **All checks passed!**
- `uv run ruff format --check .` (whole repo) — **61 files already formatted** (no reformatting needed).
- `npx turbo run lint typecheck test build --continue` (whole monorepo) — **36/36 tasks successful** — up from Batch 3's 34/36; the 2 previously-failing tasks (`@bot-genesis/runtime-api#test`, `@bot-genesis/standalone-runtime#test`) are now green, and every other package/app remains green (confirmed `@bot-genesis/flow-executor#test` still 68/68, `@bot-genesis/control-plane-api#test` still 58/58, `@bot-genesis/studio-web#build` still green).
- **Real, manual, non-mocked smoke test**: booted `uv run uvicorn app.main:app --host 127.0.0.1 --port 8731` as a genuine background process (not TestClient), confirmed `GET /health` → `200`, then `POST /run` with a real HTTP request body containing an inline `flowIr` (`chat_input → chat_output`, no LLM/API key needed) — got back a real, non-mocked HTTP response: `{"schemaVersion": "2026-01", "sessionId": "<uuid>", "status": "success", "output": {"text": "hola mundo"}, "error": null, "traceId": "463d8ff6055c7476616edad29fb4df28"}`. Also confirmed a request WITHOUT `flowIr` against the same live process returns a real `400`. Server processes were killed after the smoke test.

### Remaining Tasks (next batches)

- [ ] Phase 8: `apps/control-plane-api` — Config Validation (independent — parallel-safe, unblocked since Phase 1)
- [ ] Phase 9: `apps/control-plane-api` — Run Proxy (code parallel-safe; e2e needs Phase 7 — Phase 7 now done)
- [ ] Phase 10: Cross-Cutting Integration Verification (needs Phases 6, 7, 9 — Phase 6 + 7 done)
- [ ] Phase 11: Final Verification — Success Criteria

### Status

5/5 tasks assigned to this batch complete (Phase 7: 7.1-7.5). Ready for the next apply batch — Phase 8 is independently parallel-safe and can start immediately; Phase 9's code is also parallel-safe with Phase 8, though its e2e integration test (9.9) can now be written meaningfully since Phase 7's real `/run` exists.

## Orchestrator Verification (post-batch, independent re-run) — the milestone batch

This is the batch where `/run` genuinely starts responding over real HTTP, so this pass went beyond pytest/turbo counts into a real manual smoke test.

- `uv run pytest -q` from root → **135 passed, 0 failed** (up from 124/3 — the 3 previously-stale tests are now genuinely fixed, not just made to pass artificially). `ruff check`/`format --check` → clean (61 files).
- Full clean monorepo rebuild: `npx turbo run lint typecheck test build --force` → **36/36 green** (up from Batch 3's 34/36 — exactly the recovery this batch promised).
- **Independent real HTTP smoke test** (not trusted from the batch's own report): booted `uv run uvicorn app.main:app` as a genuine background process on a scratch port, then:
  - `POST /run` with NO `flowIr` → real **400**, `{"detail":"flowIr is required"}`.
  - `POST /run` with a real, minimal `chat_input → chat_output` `flowIr` (no LLM/API key needed) → real **200**: `{"status":"success","output":{"text":"hola mundo"},"traceId":"f301910509d0dc1c64cf547dff933c89",...}` — the flow genuinely executed and echoed the input text through the real compiled graph, with a real trace ID. This is not mocked in any way — a live HTTP call against the live compiled LangGraph engine.
  - Server process killed and confirmed gone (`ps aux` clean) after the test — no leftover state.

All claims held up, and the manual smoke test proves the milestone independently: this project's runtime went from "everything returns 501" to "a real flow executes end-to-end over HTTP" in this batch. Proceeding straight to Batch 5 (Phase 8-9: control-plane-api config validation + run proxy) per "todo de largo."

## Batch 5 — Phase 8 (`apps/control-plane-api` Config Validation) + Phase 9 (`apps/control-plane-api` Run Proxy)

### Completed Tasks (Phase 8)

- [x] 8.1 Added `@bot-genesis/provider-contracts` to `apps/control-plane-api/package.json`'s `dependencies` and `@bot-genesis/node-definitions` to `devDependencies`. `pnpm install` symlinked both workspace packages (`node_modules/@bot-genesis/{provider-contracts,node-definitions}`) with no lockfile/registry churn (pure `workspace:*` path deps).
- [x] 8.2 Created `src/bot-versions/node-config-validation.ts` — `NODE_CONFIG_VALIDATORS` (a `Readonly<Record<string, validator | null>>`, `null` = known-but-uncontracted for `chat_input`/`chat_output`, absent key = unknown type), `findNodeConfigViolation(flowIr)` returning the FIRST violation (`{nodeId, nodeType, result}`, `result: null` meaning unknown type) or `null`. `schemaVersion` is inherited from the enclosing `FlowIr` and spread BEFORE `node.config` (so an explicit-but-wrong `schemaVersion` still fails the `const` check) — verbatim per design.md §8, matching the exact `coerce_config`-style fix the Python side applied in Batch 3.
- [x] 8.3 Wrote the drift-guard test (`node-config-validation.spec.ts`): `Object.keys(NODE_CONFIG_VALIDATORS).sort()` equals `BASE_NODE_DEFINITIONS.map(d=>d.type).sort()`, and every `configContract`-bearing definition maps to a non-null validator, every other one to `null`. Also 12 additional cases: valid/invalid configs for all 4 validated node types (each asserting the correct `nodeId`), chat_input/chat_output skip (arbitrary/empty config), unknown-type rejection (distinguishing `result: null` from a failed-validator case), and a whole-flow "everything valid" case.
- [x] 8.4 Widened `toValidationErrorBody`'s `field` param from `"canvas" | "flowIr"` to `string` (both existing call sites — `"canvas"`, `"flowIr"` — keep compiling verbatim, string literals are assignable to `string`) and added an optional third `nodeId` param, spread into the response body only when supplied.
- [x] 8.5 Wired `findNodeConfigViolation(flowIr)` into `BotVersionsService.create()` immediately after the existing `validateFlowIr` gate (and after the `!canvas || !flowIr` unreachable-guard, so `flowIr` is a real, non-null `FlowIr` by this point) and BEFORE the version-coherence check / DB insert. Unknown node type → a dedicated `BadRequestException` naming `flowIr.nodes[id].type`; a failed provider-config validator → `toValidationErrorBody("flowIr.nodes[id].config", result, nodeId)`. Nothing touches the database on either path.
- [x] 8.6 Tests written at BOTH layers: unit (`node-config-validation.spec.ts`'s 14 tests, plus 4 new cases added to `bot-versions.service.spec.ts` — malformed `llm`, malformed `tts`/`stt`/`http_tool`, chat_input/chat_output-skip-and-persist, unknown-type-reject, all asserting `botVersionsRepository.create` was never called) AND a real-Postgres integration tier (4 new tests appended to `test/integration/bot-versions-validation.int-spec.ts`, each re-reading `count()` from the real `bot_versions` table to prove nothing persisted, per the spec's literal "re-reading the version list shows no new row" wording). All 5 `control-plane-crud` "JSONB Flow-Schema Validation" scenarios are covered at both layers.

### Completed Tasks (Phase 9)

- [x] 9.1 Created `src/bot-versions/trace-context.ts` — `resolveTraceparent(header)`: forwards a well-formed W3C `traceparent` (regex-validated per §3.2.2.3 — version `00`, non-all-zero trace-id/parent-id), else synthesizes a fresh one with the sampled `01` flag via `node:crypto`'s `randomBytes`. Verbatim per design.md §11.
- [x] 9.2 Created `src/bot-versions/runtime-client.service.ts` — `RuntimeClientService`: `ConfigService.getOrThrow("RUNTIME_API_URL")` (boots-aborts if unset), `RUNTIME_RUN_TIMEOUT_MS` parsed explicitly via `Number.parseInt` (NOT `configService.get<number>()`, which does not coerce — the exact `DATABASE_POOL_MAX`-class bug design.md calls out), Node 22 global `fetch` + `AbortSignal.timeout`. Every failure mode maps to `BadGatewayException` (502): fetch rejection (connection refused/DNS/client-timeout), non-2xx, non-JSON body, and — critically — a JSON body that fails `validateRunResult` (the same fail-closed "trust nothing that crosses a boundary" discipline the write path already uses). Never 500, never 504.
- [x] 9.3 Created `src/bot-versions/dto/run-bot-version.dto.ts` — `RunInputDto` (`text`, `@MaxLength(32_000)`), `RunBotVersionDto` (`input` nested + validated via `@Type(()=>RunInputDto)`, optional `sessionId` (`@MinLength(1)`), optional `variables` (`@IsObject()`, deep-validated only by Ajv against `run-request.schema.json` downstream — not by class-validator, which cannot express `Record<string,string>`).
- [x] 9.4 Added `BotVersionsService.run()`: reuses `findOne()` verbatim for org-scoped 404 (a version in another org 404s before any network call), builds a `RunRequest` (`flowId` derived from `botVersion.flowIr.flowId`, `version` from `botVersion.version`, `input`/`variables` from the DTO, `sessionId` spread CONDITIONALLY — never `sessionId: dto.sessionId`, since Ajv sees a present-but-`undefined` key as present and fails its `minLength` check), Ajv-validates the assembled `RunRequest` via `validateRunRequest` before it ever leaves this process, then delegates to `RuntimeClientService.run()`.
- [x] 9.5 Added `POST :version/run` to `bot-versions.controller.ts`: `@HttpCode(HttpStatus.OK)` (a run is not a creation — `@Post` defaults to 201), reuses `BotVersionParamsDto` (the exact `GET :version` addressing pattern), calls `resolveTraceparent(request.headers.traceparent)`. Authentication is inherited from the global `JwtAuthGuard` (`APP_GUARD` in `AppModule`) with zero extra code — no `@Public()` on this route.
- [x] 9.6 Updated `bot-versions.module.ts`: added `RuntimeClientService` to `providers`, added `ConfigModule` to `imports` (harmless alongside `AppModule`'s already-global `ConfigModule.forRoot`, but matches design's explicit instruction and keeps the dependency visible in this module's own graph).
- [x] 9.7 Added `RUNTIME_API_URL`/`RUNTIME_RUN_TIMEOUT_MS` to `apps/control-plane-api/.env.example`; added the same two vars to `docker-compose.yml`'s `control-plane-api` service (`RUNTIME_API_URL: http://runtime-api:8000` — the compose-network-internal service name/port, NOT `localhost`) and a dev-only `OPENAI_API_KEY` placeholder to the `runtime-api` service (needed only if a flow actually executes an `openai`-provider `llm`/`stt`/`tts` node; `chat_input`/`chat_output`/`http_tool` flows need none). **Also required, and NOT explicitly named in the task list but necessary for correctness** (see Deviations): added `RUNTIME_API_URL`/`RUNTIME_RUN_TIMEOUT_MS` to `turbo.json`'s `test:integration` task's `env` allowlist and to `.github/workflows/ci.yml`'s `node` job env block, and a default to `test/jest.setup.ts` (unit tier only) — `RuntimeClientService` is eagerly constructed by Nest whenever `BotVersionsModule`/`AppModule` boots (not lazily, only when the run route is hit), so EVERY existing test that boots the real `AppModule` (unit `test/app.module.spec.ts`, and all 4 pre-existing `*.int-spec.ts` files) would otherwise fail at DI time with `Configuration key "RUNTIME_API_URL" does not exist` — confirmed this failure mode directly (red, then fixed, then green) rather than assumed.
- [x] 9.8 Wrote `runtime-client.service.spec.ts` — 7 tests: 200 + validated `RunResult` returned; `{baseUrl}/run` construction + trailing-slash stripping + `traceparent` header forwarding + JSON body match; fetch-rejection → 502; non-2xx → 502; non-JSON body → 502; schema-invalid `RunResult` body → 502; `getOrThrow` failure at construction time (misconfigured boot) propagates. `global.fetch` stubbed via `jest.fn()` returning real `Response` objects (Node 22's global `Response`, not a hand-rolled fake) — restored via `afterEach` so no test leaks its stub into another file.
- [x] 9.9 Wrote `test/integration/run-proxy.int-spec.ts` — 6 tests against REAL Postgres (real org/project/bot/BotVersion rows created through the real HTTP surface, exactly matching `harness.ts`'s established pattern) with `global.fetch` STUBBED, per design.md §13's own Testing Strategy table ("*.int-spec.ts against real Postgres, fetch stubbed"): 200 happy path + BotVersion row byte-identical before/after (no mutation — confirmed via a real `db.select()` diff, not just an HTTP-status assertion); `traceparent` forwarding (asserts the exact header value reaches the stubbed `fetch` call); 404 cross-org; 401 no-token; 502 on a stubbed fetch-rejection; 502 on a stubbed non-2xx. **Additionally — because design.md explicitly invites it ("worth the effort if your environment allows it") and the task's own "closes the loop" framing — ran a REAL, non-stubbed, non-mocked end-to-end smoke test** (both `runtime-api` and `control-plane-api` booted as genuine OS processes against a real, freshly-provisioned Postgres container) covering the identical 5 scenarios (200/traceparent-round-trip/404/401/502-on-a-REAL-closed-port) — see "Real Smoke Test" below. This found and fixed a real bug (see Deviations) that the stubbed-fetch integration tier could NOT have caught, because it never exercises the real Python-side JSON serialization.

### Files Changed

| File | Action | What Was Done |
|------|--------|---------------|
| `apps/control-plane-api/package.json` | Modified | +`@bot-genesis/provider-contracts` (dependency), +`@bot-genesis/node-definitions` (devDependency) |
| `apps/control-plane-api/src/bot-versions/node-config-validation.ts` | New | `NODE_CONFIG_VALIDATORS`, `findNodeConfigViolation()` |
| `apps/control-plane-api/src/bot-versions/node-config-validation.spec.ts` | New | 14 tests incl. the drift guard |
| `apps/control-plane-api/src/bot-versions/bot-versions.service.ts` | Modified | `toValidationErrorBody` widened (+`nodeId`); `findNodeConfigViolation` wired into `create()`; new `run()` method; constructor now injects `RuntimeClientService` |
| `apps/control-plane-api/src/bot-versions/bot-versions.service.spec.ts` | Modified | +4 node-config-validation cases in `create`; +new `run` describe block (4 tests: 404 cross-org, RunRequest shape/delegation, no-mutation, conditional `sessionId`) |
| `apps/control-plane-api/src/bot-versions/trace-context.ts` | New | `resolveTraceparent()` |
| `apps/control-plane-api/src/bot-versions/trace-context.spec.ts` | New | 7 tests |
| `apps/control-plane-api/src/bot-versions/runtime-client.service.ts` | New | `RuntimeClientService` |
| `apps/control-plane-api/src/bot-versions/runtime-client.service.spec.ts` | New | 7 tests |
| `apps/control-plane-api/src/bot-versions/dto/run-bot-version.dto.ts` | New | `RunInputDto`, `RunBotVersionDto` |
| `apps/control-plane-api/src/bot-versions/bot-versions.controller.ts` | Modified | +`POST :version/run` (`@HttpCode(HttpStatus.OK)`, `@Req()` for the inbound `traceparent`) |
| `apps/control-plane-api/src/bot-versions/bot-versions.module.ts` | Modified | +`RuntimeClientService` provider, +`ConfigModule` import |
| `apps/control-plane-api/test/integration/bot-versions-validation.int-spec.ts` | Modified | +4 tests (real-Postgres node-config-validation scenarios, real `count()` re-reads) |
| `apps/control-plane-api/test/integration/run-proxy.int-spec.ts` | New | 6 tests (real Postgres, `fetch` stubbed) |
| `apps/control-plane-api/test/jest.setup.ts` | Modified | +`RUNTIME_API_URL` default (unit tier only) — see Deviations |
| `apps/control-plane-api/.env.example` | Modified | +`RUNTIME_API_URL`, +`RUNTIME_RUN_TIMEOUT_MS` |
| `docker-compose.yml` | Modified | `control-plane-api` service +`RUNTIME_API_URL`/`RUNTIME_RUN_TIMEOUT_MS`; `runtime-api` service +dev-only `OPENAI_API_KEY` placeholder |
| `turbo.json` | Modified | `test:integration` task's `env` allowlist +`RUNTIME_API_URL`, +`RUNTIME_RUN_TIMEOUT_MS` — see Deviations |
| `.github/workflows/ci.yml` | Modified | `node` job's `env:` block +`RUNTIME_API_URL` — see Deviations |
| `apps/runtime-api/app/api/run.py` | Modified (Phase 7 file — real bug fix) | `@router.post("/run", ...)` gained `response_model_exclude_none=True` — see Deviations, this is the one out-of-batch-scope fix |
| `openspec/changes/runtime-mvp/tasks.md` | Modified | Marked 8.1-8.6, 9.1-9.9 complete with inline notes |

### Deviations from Design

1. **`as NonNullable<RunRequest["flowIr"]>` (design's literal snippet) does NOT compile — TS2352, verified by actually building, not assumed.** `botVersion.flowIr` is typed `FlowIr` (a named interface with concrete fields: `schemaVersion`, `flowId`, `version`, `nodes`, `edges`, `policies?`), and `RunRequest["flowIr"]` is `{[k: string]: unknown} | undefined`. TypeScript's single-assertion rule requires the source and target types to "sufficiently overlap" (roughly: one must be assignable to the other, ignoring excess-property checks) — a named interface with fixed fields and an index-signature type do NOT sufficiently overlap in TS's view, even though the runtime values are identical plain JSON. **Fixed** with `as unknown as NonNullable<RunRequest["flowIr"]>` — the standard, deliberate two-step escape hatch for an assertion TS cannot verify structurally but that IS sound at runtime (confirmed: `FlowIr`'s wire shape is plain JSON, and `runtime-api` re-validates it with `validate_flow_ir()` regardless). This is the exact gotcha design.md §9 flagged as "WILL bite at apply time" — it correctly predicted the problem but its own proposed one-step fix was insufficiently strong against the real compiler.
2. **`RuntimeClientService`'s eager construction meant EVERY existing test that boots the real `AppModule` now needs `RUNTIME_API_URL` set, not just run-route tests — a consequence design.md did not call out, discovered by actually running the pre-existing suite, not by inspection.** Nest instantiates all providers declared in an imported module eagerly (no lazy-loading), so `RuntimeClientService`'s constructor (`configService.getOrThrow("RUNTIME_API_URL")`) runs the instant `BotVersionsModule` is loaded — which happens for `test/app.module.spec.ts` (unit tier) and all 5 `*.int-spec.ts` files (integration tier), none of which have anything to do with the run route. Confirmed this failure mode directly: ran the suite red first (`TypeError: Configuration key "RUNTIME_API_URL" does not exist`), then fixed it by (a) adding a `RUNTIME_API_URL` default to `test/jest.setup.ts` (unit tier — mirrors the existing `DATABASE_URL`/`JWT_SECRET` pattern exactly, with the same "no connection/call is ever made at construction time" justification), and (b) adding `RUNTIME_API_URL` to `turbo.json`'s `test:integration` `env` allowlist and `.github/workflows/ci.yml`'s `node` job `env:` block (the integration tier's `jest.integration.config.mjs` deliberately has NO `setupFiles`, by design — it must come from the real environment, same as `DATABASE_URL` — so CI needed the var explicitly; a real value is not required, only presence, since every run-route integration test stubs `global.fetch`). Re-ran the full suite after both fixes: 94/94 unit, 43/43 integration, all green.
3. **A REAL, previously-undetected bug found and fixed at its root cause during the real (non-stubbed) end-to-end smoke test — NOT in this batch's own Phase 8/9 files, but in Phase 7's `apps/runtime-api/app/api/run.py`.** `RuntimeClientService.run()`'s fail-closed discipline (validate every cross-boundary JSON body against `run-result.schema.json` via `validateRunResult` before trusting it) caught something the stubbed-fetch integration tier structurally could not: a REAL `runtime-api` response to a successful `chat_input → chat_output` run included `"error": null` (and, for an error-less `output`, potentially a similarly-serialized `null` for `traceId` had it been unset) — because FastAPI's `response_model=RunResult` (Pydantic) serializes every unset-`Optional` field as an explicit JSON `null` by default, while `run-result.schema.json`'s `error`/`traceId` properties are typed as bare `{"type": "string"}` (no `"null"` in the type, and the schema is `additionalProperties: false`). Ajv correctly rejected `"error": null` as a type violation, and `RuntimeClientService` correctly mapped that to a `502 "runtime-api returned a malformed RunResult"` — the fail-closed behavior worked exactly as designed; the bug was upstream. **Root-caused, not patched around**: added `response_model_exclude_none=True` to `@router.post("/run", ...)` in `run.py` (a one-line, standard FastAPI idiom), which omits unset-Optional fields entirely instead of nulling them — matching the schema's actual contract. Verified: (a) no existing `apps/runtime-api/tests/test_run.py` assertion relied on `error`/`output`/`traceId` being explicitly `null` (confirmed by reading every assertion in that file before touching anything); (b) re-ran the FULL Python suite (135/135) and the FULL TS suite (36/36 turbo tasks) after the fix — zero regressions; (c) re-ran the real smoke test end-to-end after the fix — genuine 200 with a schema-valid `RunResult`, this time accepted by `RuntimeClientService` for real. **This bug existed since Batch 4** (its own smoke test's raw curl output literally shows `"error": null` in the logged response body) but was invisible until THIS batch's `RuntimeClientService` actually Ajv-validated that exact response shape — Batch 4 never had a schema-validating consumer to catch it. Flagging this pattern for future batches: a "real HTTP response looks right by eye" smoke test is not equivalent to "a real schema-validating consumer accepts it."

### Real Smoke Test (both real apps, real Postgres, zero mocks)

Per the task's explicit invitation ("closes the loop the whole change has been building toward — worth the effort") and following the exact container-based workaround pattern implied by prior batches (port 5432 was already occupied by an unrelated local Postgres instance, so a fresh, disposable container was provisioned on a different host port):

1. `docker run -d --name bot-genesis-test-pg -e POSTGRES_USER=botgenesis -e POSTGRES_PASSWORD=botgenesis -e POSTGRES_DB=botgenesis -p 55433:5432 pgvector/pgvector:pg17`, waited for `pg_isready`, ran `db:migrate` against it.
2. Booted `apps/runtime-api` for real: `uv run uvicorn app.main:app --host 127.0.0.1 --port 8811`. Confirmed `GET /health` → `200`.
3. Booted `apps/control-plane-api` for real: `DATABASE_URL=...55433... JWT_SECRET=... RUNTIME_API_URL=http://127.0.0.1:8811 node --loader ts-node/esm src/main.ts`. Confirmed the Nest route table logs `Mapped {/bots/:botId/versions/:version/run, POST} route`.
4. Real HTTP flow via `curl`: `POST /auth/register` → real `accessToken`; `POST /projects` → real project; `POST /bots` → real bot; `POST /bots/:botId/versions` with a real, valid `chat_input → chat_output` canvas+flowIr → real `201` + persisted `BotVersion`.
5. `POST /bots/:botId/versions/0.1.0/run` with `Authorization: Bearer <token>` + `traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01` + `{"input":{"text":"hola mundo real"}}`:
   - **Before the fix**: real `502` — `{"message":"runtime-api returned a malformed RunResult", ...}` (the bug, caught for real — see Deviation 3).
   - **After the fix**: real `200` — `{"schemaVersion":"2026-01","sessionId":"<uuid>","status":"success","output":{"text":"hola mundo real"},"traceId":"4bf92f3577b34da6a3ce929d0e0e4736"}`. **`traceId` is byte-identical to the trace-id segment of the `traceparent` header sent** — proving W3C trace-context propagation genuinely survives the real inter-process HTTP hop (ADR-0008), not merely asserted in a unit test.
6. `POST .../run` with NO `Authorization` header → real `401`.
7. Registered a second org/token, called `POST /bots/:firstOrgBotId/versions/.../run` with the SECOND org's token → real `404` (`{"message":"Bot not found",...}`).
8. Killed the `runtime-api` process (`kill`, confirmed dead via a failed `curl -m 2` against its `/health`), then called the run route again with the FIRST org's valid token → real `502` — `{"message":"runtime-api is unavailable",...}` — against a genuinely unreachable process, not a stubbed rejection.
9. Cleaned up: killed the `control-plane-api` process, `docker rm -f bot-genesis-test-pg`. Confirmed via `ps aux` that no smoke-test process was left running.

Every scenario named in the task list's own "Real tests" section is now proven against real, non-mocked infrastructure: 200 happy path, 404 cross-org, 401 no-token, 502 (never 500) on genuine unreachability.

### Issues Found

- The `response_model_exclude_none` bug in `apps/runtime-api/app/api/run.py` (Deviation 3) — real, found via the real smoke test, fixed at root cause, verified with a full regression re-run of both languages' test suites.
- Both eager-construction / CI-env gaps (Deviation 2) — real, found by running the existing suite, fixed by adding the missing env plumbing, not by loosening `getOrThrow` to `get`.

### Verification (thorough — per the standing lesson: run ruff explicitly, not just pytest; and now also: run a real smoke test, not just curl-and-eyeball a body)

- `pnpm install` — clean; `@bot-genesis/provider-contracts`/`@bot-genesis/node-definitions` symlinked into `apps/control-plane-api/node_modules/@bot-genesis/`, zero lockfile churn.
- `npx turbo run build --filter=@bot-genesis/control-plane-api` — caught the TS2352 (Deviation 1) on first attempt; fixed; re-ran, **8/8 tasks green**.
- `npx turbo run lint typecheck --filter=@bot-genesis/control-plane-api` — clean (no `typecheck` script exists for this package — same as every prior batch's finding for Python-only packages — `build`'s `tsc` is the real type-check gate).
- `npx turbo run test --filter=@bot-genesis/control-plane-api` — caught the `RUNTIME_API_URL`-missing-in-unit-tier gap (Deviation 2) on first attempt; fixed via `jest.setup.ts`; re-ran, **16/16 suites, 94/94 tests green** (up from Batch-1-era 58, now including 4 new `bot-versions/*.spec.ts` files: `node-config-validation.spec.ts`, `trace-context.spec.ts`, `runtime-client.service.spec.ts`, plus new cases in the existing `bot-versions.service.spec.ts`).
- Provisioned a disposable Postgres container (port 5432 was occupied by an unrelated pre-existing local instance — confirmed via `pg_isready`/`psql` auth failure before assuming it was safe to reuse), ran `db:migrate` against it, then `npx turbo run test:integration --filter=@bot-genesis/control-plane-api` with `RUNTIME_API_URL` set — **5/5 suites, 43/43 tests green** (up from the pre-existing 39 — +4 new node-config-validation integration cases across the malformed-config table, unknown-type, and skip-validation scenarios).
- `npx turbo run lint typecheck test build --continue` (whole monorepo, ALL 12 packages/apps) — **36/36 tasks green**, confirming zero regressions anywhere (Python side untouched by Phase 8/9's own diffs at this point — the `run.py` fix came later and was re-verified separately below).
- Real end-to-end smoke test (see "Real Smoke Test" above) — found and fixed the one real, out-of-batch-scope bug (Deviation 3).
- **After the `run.py` fix**: `uv run pytest -q` from root → **135/135 passed** (unchanged count — confirmed no test asserted the old `null`-inclusive shape). `uv run ruff check .` → clean. `uv run ruff format --check .` → **61 files already formatted** (the one-line/one-decorator-arg change needed no reformatting). `npx turbo run lint typecheck test build --continue` (whole monorepo, re-run after the Python fix) → **36/36 green** again.
- Torn down the smoke-test container and both smoke-test processes; confirmed via `ps aux` that nothing was left running.

### Remaining Tasks (next batches)

- [ ] Phase 10: Cross-Cutting Integration Verification (needs Phases 6, 7, 9 — all three now done, Phase 10 is UNBLOCKED)
- [ ] Phase 11: Final Verification — Success Criteria

### Status

15/15 tasks assigned to this batch complete (Phase 8: 8.1-8.6, Phase 9: 9.1-9.9). Every dependency this whole change lists (Phases 1-9) is now satisfied. Ready for the next apply batch — Phase 10 (cross-cutting integration verification) is the natural next step, followed by Phase 11's final success-criteria gate. Given the real end-to-end smoke test already exercised in this batch (a real flow through a real `control-plane-api` → real `runtime-api` → real Postgres, with real trace-context propagation confirmed), much of Phase 10's substance is already empirically proven; Phase 10/11's implementer should still write the FORMAL automated tests the task list specifies (in-memory `SpanExporter` assertions, the `RunRequest`/no-audio-field schema introspection, the repo-wide secret sweep) rather than relying on this batch's manual verification as a substitute.

### Orchestrator Independent Verification (Batch 5)

Reverified from scratch, independent of the sub-agent's own report above — clean rebuild, then a SEPARATE real smoke test built from scratch (own disposable Postgres container, own curl sequence), not a re-run of the sub-agent's.

- Read `node-config-validation.ts` and `runtime-client.service.ts` in full — logic is sound: `Object.hasOwn` correctly distinguishes "known type, no contract" (`null`) from "unknown type" (absent key); `schemaVersion` inheritance is spread-order-correct (node config can't override it); `RuntimeClientService` maps every upstream failure mode (connect error, non-2xx, non-JSON, schema-invalid body) to 502, never 500/504.
- `pnpm install` clean, `uv sync` clean.
- `npx turbo run lint typecheck test build --force` (whole monorepo, cache forced off) → **36/36 green**.
- `uv run pytest -q` from root → **135/135 passed**.
- `uv run ruff check .` → clean. `uv run ruff format --check .` → 61 files already formatted.
- Confirmed `@bot-genesis/provider-contracts` is a real `dependencies` entry in `apps/control-plane-api/package.json` (not just claimed).
- Provisioned my OWN disposable Postgres container (`botgenesis-verify-pg`, `--network host`, port 15432), ran real `db:migrate` against it.
- Booted real `apps/runtime-api` (uvicorn, port 18000) and real `apps/control-plane-api` (port 13001, `RUNTIME_API_URL=http://localhost:18000`) as genuine OS processes.
- Real HTTP sequence via curl: register → real project → real bot → real bot-version (valid `chat_input→chat_output` flow) → `POST .../run` with a real `traceparent` header → real `200` with `traceId` **byte-identical** to the sent traceparent's trace-id. Independently reproduces the sub-agent's Deviation-3 finding: confirms the post-fix behavior is genuinely correct, not just claimed.
- `POST .../run` with no `Authorization` → real `401`.
- Registered a second org, called the first org's run route with the second org's token → real `404`.
- `POST /bots/:botId/versions` with a `llm` node missing `model` → real `400` with `"nodeId":"n2"` and the exact Ajv `required`/`missingProperty:"model"` detail — Phase 8's validation gate confirmed working against a real, previously-untested malformed payload (not one from the sub-agent's own test suite).
- Killed the real `runtime-api` process (confirmed dead via a failed `curl --max-time 3`), retried the run route → real `502` (`"runtime-api is unavailable"`), never 500.
- Ran the formal `test:integration` suite (own env vars, my own disposable Postgres) → **5/5 suites, 43/43 tests green**, including `run-proxy.int-spec.ts` and `bot-versions-validation.int-spec.ts`.
- Cleaned up: killed both smoke-test processes, `docker rm -f botgenesis-verify-pg`, confirmed via `ps aux`/`docker ps -a` that nothing was left running.

**Verdict: Batch 5 holds up completely.** Every claim in the sub-agent's own report — including the `response_model_exclude_none` bug fix — reproduced independently with a fresh, separately-constructed test setup. No discrepancies found.

## Batch 6 (FINAL) — Phase 10 (Cross-Cutting Integration Verification) + Phase 11 (Final Success-Criteria Gate)

Read this file in full (Batches 1-5) before starting, per instruction. Phases 1-9 confirmed complete and independently re-verified twice already (see the two "Orchestrator Verification" passes above) — this batch does NOT re-touch any Phase 1-9 file except where explicitly noted below.

### Survey first (per instruction): what already satisfied Phase 10/11 before writing anything new

Read every file named in this batch's brief before writing code, and confirmed the following were **already satisfied by prior batches, cited, not duplicated**:

- 10.1 (e2e `/run` fake-adapter test) — `apps/runtime-api/tests/test_run.py::test_run_endpoint_executes_successfully_and_returns_a_real_run_result` (Batch 4).
- 11.2/11.3 (malformed config 400 + no bypass) — `apps/control-plane-api/test/integration/bot-versions-validation.int-spec.ts` (Batch 5) + a fresh audit this batch (see 11.3 below).
- 11.4 (standalone-runtime zero diffs, no git repo) — `apps/runtime-api/tests/test_regression_single_executor.py` (Phase 6) already does the EXACT `inspect.signature(execute_via_runtime_api) == inspect.signature(execute_via_standalone_runtime)` comparison the task asks for, plus stronger `is`/`id()` identity checks. No gap.
- 11.5/11.6 (error-as-value + timeout/retry) — `packages/flow-executor/tests/test_executor.py::TestErrorAsValueNeverRaises` + `tests/test_policies.py` (Batch 3). No gap.
- 11.7 (404/401/502 on run-proxy) — `apps/control-plane-api/test/integration/run-proxy.int-spec.ts` (Batch 5, independently re-verified twice). No gap.
- 11.9's stt/tts-unit-tested-against-fakes half — `packages/flow-executor/tests/test_nodes_stt.py`/`test_nodes_tts.py` (Batch 3). No gap.

### Genuine gaps found and closed this batch

**10.2 / 11.8 — span assertion through the real `/run` HTTP surface, `RunResult.traceId` specifically.** `packages/flow-executor/tests/test_tracing.py` (Batch 3) already proves span-count/trace-id-match at the `flow_executor.execute()`/`ExecutionResult.trace_id` level, but nothing previously asserted the literal wire-contract field `RunResult.traceId` against an injected span exporter through the real `/run` route. **New file**: `apps/runtime-api/tests/test_run_tracing.py` — reuses the exact `_capture_flow_executor_spans`/`_flush` OTel-singleton-safe pattern already established and empirically verified in Batch 3 (flow-executor's own `test_tracing.py`) and Batch 3's fix to `packages/observability`'s own test; posts a 3-node `chat_input→llm→chat_output` flow through `TestClient(app).post("/run", ...)`, asserts exactly 1 root `flow.execute` span + exactly 3 `flow.node` child spans (one per node id `in`/`llm`/`out`), and `response.json()["traceId"] == format(root_span.context.trace_id, "032x")`. 1 test, passes.

**10.3 / 11.9 — "no audio field" schema-level assertion, both language sides, PLUS a real pipeline gap found while verifying the enforcement claim.**

- Python (real gap-fill, no pipeline issue): added `packages/shared-types/tests/test_validators.py::TestNoAudioFieldOnRunRequest` — 3 new tests. `test_input_model_has_exactly_the_text_field_no_audio_field` introspects `RunRequest.model_fields["input"].annotation.model_fields.keys()` DIRECTLY (real Pydantic reflection — Python does not erase types at runtime the way TS does) and asserts it equals exactly `{"text"}`; `test_run_request_top_level_has_no_audio_related_field` does the same at the top level; `test_rejects_a_request_whose_input_carries_an_audio_field` is the behavioral counterpart (`validate_run_request` rejects an `audio` key via the real `additionalProperties: false` schema gate).
- TS: added a "No Audio Field on RunRequest" describe block to `packages/shared-types/test/validators.test.ts` — a runtime rejection test (`validateRunRequest` rejects an `input.audio` key) plus a **compile-time** type-level assertion (`AssertNoAudioKey<keyof RunRequest["input"]>`), since a generated TS `interface` has no runtime shape to reflect on — this is the ONLY form "introspecting the generated TS type" can literally take.
- **Real gap found and fixed, not assumed — verified the enforcement claim before stating it, per standing instruction.** Initially wrote the compile-time assertion assuming it would be "enforced by `tsc` (the `build` script)". Before finalizing that claim, checked `packages/shared-types/tsconfig.json` directly: `include: ["src/**/*.ts"]`, `exclude` contains `"test"` — `tsc -p tsconfig.json` (`build`) **never type-checks `test/**/*.ts` at all**. And `vitest run` (`test`) transpiles via esbuild, which strips TS types WITHOUT checking them. So the compile-time assertion, as first written, was genuinely **inert** — it would have silently kept "passing" forever even if `audio` were later added to the schema, which is exactly the "test that passes for the wrong reason" anti-pattern this whole change's design.md repeatedly calls out and fixes elsewhere (§4a-B's TTS fixture table). **Fixed at the root, not patched around**: added `packages/shared-types/tsconfig.typecheck.json` (extends the real build config, re-includes `test/`, overrides `rootDir` to `"."` and `exclude` to drop the inherited `"test"` entry, `noEmit: true`) and a real `"typecheck": "tsc -p tsconfig.typecheck.json"` script in `package.json` — wiring into `turbo.json`'s already-defined `typecheck` task (`dependsOn: ["^build", "codegen"]`, already correct — no `turbo.json` edit needed), which until this batch was a silent no-op for EVERY package in the monorepo (no package previously defined a `typecheck` script at all). **Verified the mechanism is genuinely load-bearing, not just "runs without erroring"**: temporarily simulated an `audio` key on `RunRequest["input"]` in a throwaway scratch test file, confirmed `tsc -p tsconfig.typecheck.json` fails with a real `TS2322: Type 'true' is not assignable to type '"AUDIO FIELD LEAKED..."'`, then deleted the scratch file before finalizing. This is a genuinely new turbo task (`@bot-genesis/shared-types#typecheck`) — the monorepo-wide task count goes from **36/36 (Batch 5) to 37/37 (this batch)**, entirely accounted for by this one addition.

**10.4 — repo-wide secret sweep.** Audit only, no new code (this is an audit/confirm task, not an assert-in-code task; design.md does not call for a dedicated automated secret-scanner). Ran a multi-pattern `grep -rn` sweep across all tracked source (`sk-[A-Za-z0-9_-]{10,}`, `AKIA[0-9A-Z]{16}` AWS-style, `-----BEGIN ... PRIVATE KEY-----` blocks, real-looking `OPENAI_API_KEY=sk-...` assignments), excluding `node_modules`/`.venv`/`.turbo`/`dist`. **Zero real credentials found anywhere.** The only 2 matches in the entire repo: `docker-compose.yml`'s documented dev-only `OPENAI_API_KEY: "sk-dev-placeholder-not-a-real-key"`, and `packages/flow-executor/tests/test_tracing.py`'s own sentinel value (`sk-super-secret-sentinel-value-should-never-leak`) — a fake test secret the test ITSELF asserts must never leak into a span/log, the opposite of a real credential. Confirmed `.github/workflows/ci.yml`'s `python` job sets no provider-credential env var at all, and the `node` job's env block (`DATABASE_URL`/`JWT_SECRET`/`JWT_EXPIRES_IN`/`RUNTIME_API_URL`) likewise carries none — every LLM-touching automated test uses a fake adapter or stubbed `httpx` transport. Note: the sandbox's own file-access permission layer blocks direct `Read`/`cat`/`grep` of `apps/control-plane-api/.env.example` as an explicit safety guard (a real, useful protection against accidental credential exfiltration) — but the repo-wide recursive `grep` sweep DID traverse into that file successfully (confirmed via a separate `find`), and it returned zero secret-pattern matches from it.

**10.5 — manual smoke-test runbook, real `OPENAI_API_KEY`, NOT automated in CI.** Added a new "Manual Smoke Test Runbook — real `OPENAI_API_KEY` (NOT run in CI)" subsection to `openspec/changes/runtime-mvp/design.md` §13 (Testing Strategy), immediately after the ADR-0002 identical-execution test section (the location design.md itself invites — "e.g. in design.md's testing strategy section" — no dedicated `docs/` location is called for elsewhere in the design). Contents: exact prerequisites (never commit the key), an exact `uvicorn` boot command exporting `OPENAI_API_KEY` only into the invoking shell, a real `curl` `/run` request body for a `chat_input → llm → chat_output` flow (including `systemPrompt`, exercising §4a-A's real schema field too), what to manually confirm (200/success/real non-empty on-topic `output.text`/populated `traceId` — explicitly non-deterministic, hence manual, hence never in CI), a **negative check** (unset the key, restart, retry — expect `200` + `status="error"` naming the missing env var via `resolve_secret`'s `MissingSecretError`, never a leaked `401`/`500`), and explicit teardown instructions. Did **not** actually execute this runbook against a real OpenAI key during this batch — no real key is available in this environment, and the task is explicit that this step is deliberately manual/human-run, never automated.

### Files Changed

| File | Action | What Was Done |
|------|--------|---------------|
| `apps/runtime-api/tests/test_run_tracing.py` | New | 1 test — span assertion through the real `/run` HTTP surface, `RunResult.traceId` match (10.2/11.8) |
| `packages/shared-types/tests/test_validators.py` | Modified | +`TestNoAudioFieldOnRunRequest` (3 tests) — Pydantic-model introspection + behavioral rejection (10.3/11.9) |
| `packages/shared-types/test/validators.test.ts` | Modified | +"No Audio Field on RunRequest" describe block (2 tests) — runtime rejection + compile-time type assertion (10.3/11.9) |
| `packages/shared-types/tsconfig.typecheck.json` | New | Real typecheck config covering `src/` + `test/`, closing the "compile-time assertion was inert" gap found this batch |
| `packages/shared-types/package.json` | Modified | +`"typecheck": "tsc -p tsconfig.typecheck.json"` script — wires into turbo's pre-existing, previously-unused `typecheck` task |
| `openspec/changes/runtime-mvp/design.md` | Modified | +"Manual Smoke Test Runbook — real `OPENAI_API_KEY`" subsection under §13 Testing Strategy (10.5) |
| `openspec/changes/runtime-mvp/tasks.md` | Modified | Marked 10.1-10.5, 11.1-11.11 complete with inline citations/notes; Phases 1-9 untouched |

### Deviations from Design

1. **A new `packages/shared-types/tsconfig.typecheck.json` + `typecheck` script were added — not named anywhere in design.md or tasks.md.** This is not a freelance architectural choice; it is the minimum fix required to make task 10.3's TS-side claim ("introspect the generated RunRequest TS type") actually TRUE and enforced, rather than a silently-inert assertion. Scoped to exactly one package, adds zero new dependencies, and wires into a turbo task (`typecheck`) that `turbo.json` already defines but no package previously implemented — so this closes a pre-existing, latent gap in the pipeline rather than inventing new infrastructure. Verified genuinely load-bearing via a deliberate, then-reverted, simulated violation (see above).
2. No other deviations. Every other Phase 10/11 task was either already fully satisfied by Batches 1-5 (cited, not duplicated) or closed with a narrowly-scoped new test matching the exact gap identified.

### Issues Found

- The TS "compile-time enforcement" gap above (found and fixed at its root, not patched around).
- No other issues. No regressions in any Phase 1-9 file — none were touched except `design.md` (additive new subsection) and `tasks.md` (checkbox/citation updates).

### Verification (thorough — final batch, extra rigor per instruction)

- `uv sync` — clean.
- `uv run pytest -q` from root — **139 passed, 0 failed** (up from Batch 5's 135: +1 `test_run_tracing.py`, +3 `TestNoAudioFieldOnRunRequest`).
- `uv run ruff check .` — **All checks passed!**
- `uv run ruff format --check .` — **62 files already formatted.**
- `npx turbo run lint typecheck test build --force` (whole monorepo, cache forced off) — **37/37 tasks successful** (up from Batch 5's 36/36 — the +1 is `@bot-genesis/shared-types#typecheck`, a genuinely new, previously-nonexistent task, fully accounted for above). Confirmed per-package counts inside that run: `@bot-genesis/runtime-api#test` 16/16 (up from 15, +1 `test_run_tracing.py`), `@bot-genesis/control-plane-api#test` 94/94 (unchanged), `@bot-genesis/shared-types#test` 14/14 (up from 12, +2 new TS tests), `@bot-genesis/shared-types#typecheck` genuinely runs now (was previously a silent no-op for every package in the repo) and passes, `@bot-genesis/studio-web#build` still green.
- **Real, non-mocked integration-tier run** (per this batch's own "be extra rigorous" instruction, and to verify CI/local consistency for 11.11): provisioned a disposable Postgres container (`bot-genesis-batch6-pg`, port 55434), ran the real `db:migrate` against it, then `npx turbo run test:integration --force` with the exact env vars `.github/workflows/ci.yml`'s `node` job sets (`DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `RUNTIME_API_URL`) — **5/5 suites, 43/43 tests green** (`tenant-isolation.int-spec.ts`, `crud.int-spec.ts`, `bot-versions-validation.int-spec.ts`, `run-proxy.int-spec.ts`, `boot-without-migrate.int-spec.ts`). Container torn down and confirmed gone via `docker ps -a` afterward.
- `pnpm install --frozen-lockfile` — clean, confirming the `package.json` script addition did not require any lockfile change (no new dependency, only a script).
- **CI workflow / local-run consistency check (11.11's explicit ask)**: read `.github/workflows/ci.yml` in full. `python` job's exact sequence (`uv sync` → `uv run ruff check .` → `uv run ruff format --check .` → `uv run pytest`) was reproduced verbatim above, all green. `node` job's exact sequence (`pnpm install --frozen-lockfile` → `pnpm turbo run lint typecheck test build` → `pnpm --filter @bot-genesis/control-plane-api db:migrate` → `pnpm turbo run test:integration`) was reproduced (via `npx turbo` rather than `pnpm turbo` — the same underlying `turbo` binary and task graph either way, and `pnpm install --frozen-lockfile` was separately confirmed clean) — all green, including the real-Postgres integration tier. No discrepancy found between what the workflow file declares and what genuinely runs green locally; both env-var sets match exactly (`RUNTIME_API_URL`, `DATABASE_URL`, `JWT_SECRET`/`JWT_EXPIRES_IN` for `node`; no provider credentials for either job).
- No git repo exists in this project (git init deliberately deferred by the user) — per instruction, did NOT attempt any `git diff`/`git status` command for 11.4; verified "zero source-file diffs" entirely via the pre-existing `inspect.signature`/identity comparison in `test_regression_single_executor.py` (see "Genuine gaps" section above — no gap, no new test needed there).

### Remaining Tasks

None. Phases 1-11 are all complete.

### Status

**16/16 tasks assigned to this batch complete** (Phase 10: 10.1-10.5, Phase 11: 11.1-11.11). **All 11 phases of `runtime-mvp` are now complete.** Ready for `sdd-verify`.

### Orchestrator Independent Verification (Batch 6, FINAL)

Reverified from scratch, separate from the sub-agent's own report — clean rebuild, own real Postgres container, and a deliberate break-and-restore experiment on the batch's most novel claim (the "genuinely load-bearing typecheck gate" for the no-audio-field assertion).

- Read `apps/runtime-api/tests/test_run_tracing.py` in full — sound: reuses the established OTel-singleton-safe capture pattern, asserts exactly 1 root span + 3 child spans with correct node ids, and the literal `body["traceId"] == root_trace_id` assertion the task demanded.
- Read `packages/shared-types/tsconfig.typecheck.json`, the new `typecheck` script wiring, and the new TS/Python "No Audio Field" test blocks — logic is sound.
- `pnpm install`, `uv sync` — clean.
- `uv run ruff check .` → clean. `uv run ruff format --check .` → 62 files already formatted.
- `npx turbo run lint typecheck test build --force` (whole monorepo) → **37/37 green**.
- `uv run pytest -q` from root → **139/139 passed**.
- **Independently reproduced the batch's central claim myself, not just re-read it**: backed up `packages/shared-types/src/generated/types.ts`, temporarily added `audio?: string` to `RunRequest["input"]`, ran `tsc -p tsconfig.typecheck.json` → genuine `TS2322: Type 'true' is not assignable to type '"AUDIO FIELD LEAKED INTO RunRequest.input..."'` failure, confirming the gate is real, not decorative. Restored the file from backup and confirmed byte-identical via `diff` before moving on.
- Re-ran `@bot-genesis/shared-types`'s own lint/typecheck/test/build in isolation after restoring → clean, 14/14 tests.
- Provisioned my OWN fresh disposable Postgres container (`botgenesis-verify-pg-b6`, `--network host`, port 15433), ran real `db:migrate`, then `npx turbo run test:integration --filter=@bot-genesis/control-plane-api --force` → **5/5 suites, 43/43 tests green**.
- Cleaned up: `docker rm -f botgenesis-verify-pg-b6`, confirmed via `docker ps -a`/`ps aux` that nothing was left running.

**Verdict: Batch 6 holds up completely.** Every claim reproduced independently, including the one genuinely novel infrastructure change (the new `typecheck` gate), which I proved is load-bearing by breaking it myself. No discrepancies found. **`runtime-mvp`'s apply phase (all 11 phases, 6 batches) is now independently confirmed done end-to-end — ready for `sdd-verify`.**
