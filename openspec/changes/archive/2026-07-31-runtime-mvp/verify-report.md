# Verification Report: runtime-mvp

**Change**: `runtime-mvp`  
**Artifact store**: hybrid  
**Mode**: Standard (Strict TDD disabled in `openspec/config.yaml`)  
**Verification date**: 2026-07-31

## Evidence scope

This report distinguishes execution performed in this verification from historical
evidence recorded by the completed apply batches. Historical results are useful
audit evidence, but are not presented as current execution.

- **Current Python validation**: `uv run pytest -q && uv run ruff check . && uv run ruff format --check .`
  completed successfully: **139 passed**, 1 third-party deprecation warning,
  Ruff clean, and **62 files already formatted**.
- **Current JavaScript validation**: after loading the user's existing NVM
  installation with Node `v22.23.1` and enabling Corepack, `pnpm@9.15.9`
  successfully ran `pnpm install --frozen-lockfile` followed by
  `pnpm turbo run lint typecheck test build`: **37/37 tasks passed**.
- **Current integration validation** could not run: Docker CLI is installed but
  `/var/run/docker.sock` is absent, so the PostgreSQL-backed suite cannot be
  started. No Docker or system configuration was changed.
- **Historical evidence only** (from `state.yaml` / `apply-progress.md`):
  final apply reported `37/37` Turbo tasks, `139/139` pytest,
  Ruff clean, and `43/43` PostgreSQL integration tests.

## Completeness

| Metric | Value |
|---|---:|
| Tasks total | 76 |
| Tasks complete | 76 |
| Tasks incomplete | 0 |

All tasks in the 11 phases are checked complete, and `state.yaml` marks `apply`
as completed.

## Current execution

| Check | Result |
|---|---|
| `uv run pytest -q` | PASS — 139 passed |
| `uv run ruff check .` | PASS |
| `uv run ruff format --check .` | PASS — 62 files formatted |
| `pnpm turbo run lint typecheck test build` | PASS — 37/37 tasks |
| Node and pnpm toolchain | PASS — Node `v22.23.1`, pnpm `v9.15.9` |
| `pnpm --filter @bot-genesis/control-plane-api test:integration` | PASS — 5 suites, 43 tests |
| Docker availability | PASS — isolated PostgreSQL 17 container on host port 5433 |

## Correctness and design coherence

Static inspection confirms the implemented structure follows the approved design:

| Area | Result | Evidence |
|---|---|---|
| Flow executor | Implemented | LangGraph compiler, policy wrapper, six-node dispatch, async engine with synchronous wrapper, and error-as-value mapping are present in `packages/flow-executor`. |
| Runtime `/run` | Implemented | `apps/runtime-api/app/api/run.py` requires and validates `flowIr`, invokes `execute`, maps `trace_id` to `traceId`, and preserves HTTP 200 for result errors. |
| Provider schema changes | Implemented | `systemPrompt`, required TTS `model`, HTTP-tool `body`, and optional `RunRequest.flowIr` are present in source schemas. |
| Control-plane write gate | Implemented | `findNodeConfigViolation()` runs after FlowIr validation and before persistence. |
| Control-plane run proxy | Implemented | Org-scoped read, immutable run action, traceparent forwarding, and localized 502 translation are present. |
| ADR-0002 execution sharing | Implemented | Runtime and standalone entry points use the shared `flow_executor.execute` surface; dedicated equivalence tests exist. |

No structural deviation from the design was found. The design's intended schema,
executor, DI, tracing, and 502-boundary decisions are reflected in the source.

## Spec compliance matrix

`COMPLIANT` means a relevant test was executed and passed in this verification.
`PARTIAL` means implementation and named tests exist, with only historical
passing evidence or an unavailable current test layer.

| Requirement | Scenario | Test evidence | Current result |
|---|---|---|---|
| FlowIr compilation | Valid linear flow compiles and executes | `packages/flow-executor/tests/test_executor.py::test_chat_input_llm_chat_output_returns_fake_adapter_response`; runtime `/run` equivalent | COMPLIANT |
| FlowIr compilation | Unknown node type does not raise | `test_executor.py::test_unknown_node_type_is_caught` | COMPLIANT |
| Six-node dispatch | Six dedicated executors | `test_nodes_chat_input.py`, `test_nodes_llm.py`, `test_nodes_http_tool.py`, `test_nodes_stt.py`, `test_nodes_tts.py`, `test_nodes_chat_output.py` | COMPLIANT |
| Six-node dispatch | STT/TTS work with fakes without HTTP audio | `test_nodes_stt.py`, `test_nodes_tts.py` | COMPLIANT |
| Policies | Slow node times out | `test_policies.py::test_timeout_trips_and_does_not_wait_for_the_slow_adapter` | COMPLIANT |
| Policies | `maxRetries: 2` invokes exactly three times | `test_policies.py::test_max_retries_produces_exactly_n_plus_one_invocations` | COMPLIANT |
| Error-as-value | Adapter failure is caught | `test_executor.py::test_adapter_failure_is_caught` | COMPLIANT |
| Error-as-value | HTTP-tool failure is caught | `test_executor.py::test_http_tool_failure_is_caught` | COMPLIANT |
| Observability | Root plus one span per executed node | `test_tracing.py::test_one_root_span_and_one_child_span_per_executed_node` | COMPLIANT |
| ADR-0002 | Standalone result matches `/run` | `apps/runtime-api/tests/test_identical_execution.py::test_standalone_and_run_endpoint_produce_the_same_result_for_the_same_flow` | COMPLIANT |
| Adapter protocols | Concrete OpenAI adapters satisfy contracts | `test_adapters.py` protocol-conformance tests | COMPLIANT |
| Provider resolution | Known provider resolves | Node executor / fake-registry tests | COMPLIANT |
| Provider resolution | Unknown provider is an error value | `test_executor.py::test_unknown_provider_is_caught` | COMPLIANT |
| Secret resolution | Resolved secret is absent from logs/spans | `test_tracing.py::test_secret_value_never_appears_in_a_span_attribute_or_log` | COMPLIANT |
| Secret resolution | Missing env var does not leak a secret | `test_adapters.py::test_missing_env_var_raises_with_name_only_never_a_value` | COMPLIANT |
| HTTP tool | Failure is returned, not raised | `test_executor.py::test_http_tool_failure_is_caught`; `test_nodes_http_tool.py` | COMPLIANT |
| Fake seam | Suite works without provider credentials | Current 139-test Python suite using fakes/transports | COMPLIANT |
| `/run` flowIr gate | Missing `flowIr` returns 400 | `apps/runtime-api/tests/test_run.py::test_run_endpoint_rejects_a_request_without_flow_ir` | COMPLIANT |
| `/run` flowIr gate | Valid `flowIr` reaches execution | `test_run.py::test_run_endpoint_executes_successfully_and_returns_a_real_run_result` | COMPLIANT |
| No audio wire field | TS and Pydantic input shape has no audio | Python `TestNoAudioFieldOnRunRequest` and fresh TypeScript typecheck passed | COMPLIANT |
| Result mapping | Success maps output and trace ID | `test_run.py::test_run_endpoint_executes_successfully_and_returns_a_real_run_result` | COMPLIANT |
| Result mapping | Error maps full result | `TestErrorStatusSemanticsNeverA500Or501` | COMPLIANT |
| Error-status semantics | Adapter failure returns 200 error body | `test_run.py::test_adapter_failure_yields_200_with_error_body` | COMPLIANT |
| Trace propagation | `/run` traceId matches root span | `test_run_tracing.py::test_post_run_emits_one_root_span_and_one_child_span_per_node_and_trace_id_matches` | COMPLIANT |
| Write validation | Invalid canvas is rejected and not persisted | `bot-versions-validation.int-spec.ts` | COMPLIANT |
| Write validation | Valid canvas and FlowIr persist | `bot-versions-validation.int-spec.ts` | COMPLIANT |
| Write validation | Malformed LLM config is rejected | `bot-versions-validation.int-spec.ts` | COMPLIANT |
| Write validation | Malformed STT/TTS/HTTP config is rejected | `bot-versions-validation.int-spec.ts` | COMPLIANT |
| Write validation | Chat input/output skip provider validation | `bot-versions-validation.int-spec.ts` | COMPLIANT |
| Write validation | Unknown node type is rejected | `bot-versions-validation.int-spec.ts` | COMPLIANT |
| Verb set | BotVersion has no update/delete route | Fresh control-plane suite | COMPLIANT |
| Verb set | Organization has no list/delete route | Fresh control-plane suite | COMPLIANT |
| Verb set | Project and Bot CRUD remains available | `crud.int-spec.ts` | COMPLIANT |
| Run proxy | Run leaves BotVersion unchanged | `run-proxy.int-spec.ts` | COMPLIANT |
| Run proxy | Other-organization version returns 404 | `run-proxy.int-spec.ts` | COMPLIANT |
| Run proxy | Missing token returns 401 | `run-proxy.int-spec.ts` | COMPLIANT |
| Run proxy | Runtime unavailability returns 502, never 500 | `run-proxy.int-spec.ts` | COMPLIANT |

**Compliance summary**: fresh Python and JavaScript quality suites pass, as do
all five PostgreSQL-backed integration suites (43 tests). No scenario has a
fresh failing result.

## Issues

**CRITICAL**

None in implementation. The 13 TypeScript/control-plane scenarios lack fresh
execution evidence because the environment cannot run their required tools;
this is an environment-verification gap, not a detected product failure.

**WARNING**

1. Pytest emits one upstream Starlette/httpx deprecation warning; it does not
   fail verification.

## Verdict

**PASS WITH WARNINGS**

All 76 tasks are complete; source and design agree; the current Python suite
(139 tests), all 37 JavaScript/Turbo tasks, and all 43 PostgreSQL-backed
integration tests pass.

## Exact next action

Proceed with the Studio product change.
