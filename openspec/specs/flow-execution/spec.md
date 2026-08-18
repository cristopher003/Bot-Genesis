# Flow Execution Specification

## Purpose

Defines `packages/flow-executor`'s real engine: compiling a schema-valid `FlowIr` into a LangGraph `StateGraph`, dispatching each of the 6 node kinds, applying flow-global timeout/retry policy uniformly, mapping every failure into an `ExecutionResult` value (never an exception), and emitting spans/logs per node. This is the sole `flow_executor.execute(flow_ir)` entry point shared, unchanged, by `apps/runtime-api` and `apps/standalone-runtime` (ADR-0002).

## Requirements

### Requirement: FlowIr Compilation to StateGraph

`flow_executor` MUST compile every schema-valid `FlowIr` into a LangGraph `StateGraph`: one graph node per `FlowNode`, one edge per `FlowEdge`, plus an explicit shared state schema. LangGraph MUST be treated as an internal implementation detail — `runtime-api`, `control-plane-api`, and the wire contracts MUST NOT depend on LangGraph types.

#### Scenario: Valid linear flow compiles and executes

- GIVEN a schema-valid `FlowIr` with `chat_input -> llm -> chat_output`
- WHEN `execute(flow_ir)` is called
- THEN a `StateGraph` is compiled with 3 nodes and 2 edges
- AND `ExecutionResult(status="success", output={"text": ...})` is returned

#### Scenario: Unknown node type does not raise

- GIVEN a `FlowNode.type` not in the 6 known kinds
- WHEN `execute(flow_ir)` is called
- THEN no exception propagates
- AND `ExecutionResult(status="error", error=..., trace_id=...)` is returned

### Requirement: Node-Type Dispatch for All Six Kinds

The compiler MUST dispatch each `FlowNode` by `type` to a dedicated executor for `chat_input`, `llm`, `http_tool`, `stt`, `tts`, and `chat_output`.

#### Scenario: Each of the 6 node kinds has a dedicated executor

- GIVEN a `FlowIr` containing one node of each of the 6 kinds
- WHEN `execute(flow_ir)` is called
- THEN each node's dedicated executor is invoked exactly once for that node

#### Scenario: STT/TTS nodes are unit-testable without audio transport

- GIVEN an `stt` or `tts` node with a fake adapter injected
- WHEN the node executor runs directly (not via `/run`)
- THEN it produces a result using the fake adapter
- AND no HTTP-level audio input is required for this test

### Requirement: LLM provider dispatch

The `llm` node MUST resolve its adapter through `AdapterRegistry.resolve_llm(config.provider)` (or equivalent). With the default registry, any provider id MUST be executable via the OpenAI-compatible adapter using `baseUrl`/`apiKeyEnvVar`.

#### Scenario: Non-openai provider id executes with default registry

- GIVEN a flow with an `llm` node whose `provider` is `openrouter` (or similar) and the default `AdapterRegistry`
- WHEN the node runs with a test double replacing only the transport/adapter via overrides on the compatible map OR a Fake registered under that provider
- THEN dispatch does not fail with provider-not-found solely due to the provider string

### Requirement: Flow-Global Timeout and Retry Policy

`Policies.timeoutMs`/`maxRetries` MUST be applied uniformly to every node dispatch — no per-node policy exists.

#### Scenario: Timeout trips a slow node

- GIVEN `Policies.timeoutMs` shorter than a deliberately slow fake adapter's response time
- WHEN that node executes
- THEN `ExecutionResult(status="error", ...)` is returned
- AND execution does not hang past the configured timeout

#### Scenario: maxRetries produces exactly N+1 invocations

- GIVEN `Policies.maxRetries: 2` and a fake adapter that always fails
- WHEN the node executes
- THEN the fake adapter is invoked exactly 3 times total
- AND the final result is `ExecutionResult(status="error", ...)`

### Requirement: Error-as-Value Result Mapping

`execute()` MUST NOT raise for any schema-valid `FlowIr`. Any node, adapter, or timeout failure MUST be caught and mapped into `ExecutionResult(status="error", error=..., trace_id=..., node_traces=[...])`.

#### Scenario: Adapter failure is caught

- GIVEN an LLM node whose adapter raises an exception
- WHEN the node executes
- THEN `execute()` returns `ExecutionResult(status="error", ...)` with a populated `trace_id`
- AND no exception propagates to the caller

#### Scenario: HTTP-tool failure is caught

- GIVEN an `http_tool` node whose HTTP call fails (network error or non-2xx)
- WHEN the node executes
- THEN `ExecutionResult(status="error", ...)` is returned
- AND no exception propagates

### Requirement: Observability Per Node

Executing a flow MUST emit a root `flow.execute` span and exactly one child span per executed node, tagged `flow_id`/`version`/`session_id`/`node_id`/`node_type`, plus structured JSON stdout logs on node start/end/error.

#### Scenario: Span count matches executed node count

- GIVEN a flow with an injected in-memory `SpanExporter`
- WHEN the flow executes to completion
- THEN exactly one child span exists per executed node under the root `flow.execute` span
- AND `ExecutionResult.trace_id` equals the root span's trace id

### Requirement: Identical Execution Across Entry Points (ADR-0002)

`apps/standalone-runtime` MUST execute the identical flow with the identical result as `apps/runtime-api`'s `/run`, via the same `flow_executor.execute(flow_ir)` signature, with zero source-file changes to `standalone-runtime`.

#### Scenario: run_standalone() matches /run's result

- GIVEN the same `FlowIr` and fake-adapter configuration
- WHEN executed via `runtime-api`'s `/run` and separately via `run_standalone(flow_ir)`
- THEN both produce an equal `ExecutionResult`
- AND `apps/standalone-runtime`'s source tree has zero diffs from before this change

### Requirement: Public node executor registration

`flow_executor` MUST exponer `register_node_executor(type, fn)` que escribe
en el mismo dict `NODE_EXECUTORS` usado por el compiler.

MUST rechazar registro si `type` ya existe (core o plugin previo), salvo
que se pase `overwrite=False` por defecto.

#### Scenario: Registered type is dispatchable

- GIVEN `register_node_executor("acme_echo", fn)`
- WHEN un FlowIR incluye un nodo `acme_echo`
- THEN el compiler despacha a `fn`
- AND no reporta `unknown node type`
