# Design: runtime-mvp (Épica 5 — runtime MVP)

## Technical Approach

Four layers, none of which invents a new architectural pattern:

1. **`packages/flow-executor` becomes a real engine** built as a *compiler* (`FlowIr` → LangGraph `StateGraph`) plus a *dispatch table* (`node.type` → node executor) plus an *adapter registry* (`config.provider` → Protocol implementation). LangGraph is a strictly internal dependency: it appears in exactly two files (`compiler.py`, `executor.py`) and no LangGraph type crosses the `execute()` boundary.
2. **`execute()` keeps its positional signature and grows keyword-only parameters.** This is the single load-bearing decision of the whole change: `execute(flow_ir)` still works, verbatim, which is *why* `apps/standalone-runtime` needs zero source diffs and why the existing `test_regression_single_executor.py` identity guard stays green. Every new capability (the user's input text, variables, session id, adapter injection) arrives as a keyword-only parameter with a default.
3. **`apps/runtime-api` stays a thin translation layer** — validate `RunRequest`, gate-validate `flowIr`, attach the incoming W3C trace context, call `execute()`, map `ExecutionResult` → `RunResult`. No DB, no auth, no LangGraph.
4. **`apps/control-plane-api` gains one validator module and one HTTP client.** The validator closes the pre-existing fail-open gap at BotVersion-creation time; the client is the repo's first inter-app call and translates every upstream failure into `502`.

The three decisions this design resolves that could not be resolved earlier are **(a) who owns timeout/retry** — we do, not LangGraph, for reasons that are API-surface facts rather than preferences (§3); **(b) what `additionalProperties: false` on all four provider schemas actually means for the new write-path validation** — it means the validation is materially stricter than the proposal assumed, and needs one specific accommodation to be shippable (§7); and **(c) three provider-config fields the adapters provably need and the schemas do not have** — `LlmProviderConfig.systemPrompt`, `TtsProviderConfig.model`, `HttpToolProviderConfig.body` — which are added as **real schema fields in this change** rather than papered over with adapter-level constants and undocumented conventions (§4a).

> **Proposal amendment — deliberate, and it contradicts a line in `proposal.md`.** The Affected Areas table lists `packages/provider-contracts` schemas as **Unchanged** ("consumed as-is; no schema edits"). **That line no longer holds.** This design edits three of the four provider schemas and regenerates both codegen targets (TS + Pydantic). The reason it changed is not preference: because every provider schema is `additionalProperties: false`, an adapter-level "convention" is not a soft placeholder that an author can work around — it is a **hard wall**. A bot author who writes `systemPrompt` into an `llm` node's config gets a **400 at BotVersion creation** (§7). So "leave it as a convention for now" does not mean "slightly awkward until later"; it means *the capability does not exist and cannot be expressed by the person who owns the bot*. For the `llm` node — the single most-used node in the product — that is ship-blocking, not cosmetic. One of the three additions (`TtsProviderConfig.model`) is **breaking-if-used**; it is flagged as such at every point where it matters (§4a-B, §13, Rollout).

## Architecture Decisions

### Decision: LangGraph as the execution substrate, via a bounded FlowIr→StateGraph compiler (ADR-worthy)

| Option | Tradeoff | Verdict |
|--------|----------|---------|
| Hand-rolled topological interpreter (`dict[str, NodeHandler]` + `graphlib.TopologicalSorter`) | Smallest footprint; directly matches today's acyclic schema; but every future capability the PRD names — tool-calling loops, checkpointing, human-in-the-loop, streaming, sub-flows — is an engine we then own and maintain forever | Rejected (this was exploration.md §1's original recommendation, **reversed** by user pushback) |
| LangGraph with our `FlowIr` mapped 1:1 onto `StateGraph` | LangGraph is transitively pulled into `standalone-runtime`'s exported bundle (fights export-first minimalism); requires inventing a shared state schema `FlowIr` does not have | **Chosen** |
| LangChain `Runnable`/LCEL chains instead of `StateGraph` | Composition is linear-pipe-shaped; expressing an arbitrary node/edge DAG requires fighting the abstraction; and it is the *wrong* half of the ecosystem for the agent-loop endgame | Rejected |

**Rationale**: the work this change actually does is a **translation layer** — one `add_node` per `FlowNode`, one `add_edge` per `FlowEdge`, one `TypedDict` for shared state. That is ~200 lines of integration code, not a graph-execution engine. What we get in exchange is the substrate for the PRD's stated ambition ("agentes complejos", tool calling), which is precisely LangGraph's core competency. The bundle-weight objection is real and **accepted eyes-open**; it is measured in verify, and it only becomes a blocker if Épica 6's export story chokes on it.

**This decision is ADR-worthy — note it for the deferred `formalize-initial-adrs` change.** It is a reversal of a documented recommendation, it is expensive to undo once node executors are written against it, and the *reasoning* (bet on the ecosystem for the agent endgame, pay bundle weight now) is exactly what an ADR exists to record.

### Decision: `Policies` are enforced by our own wrapper, NOT by LangGraph's native primitives (ADR-worthy)

This is the risk the proposal flagged as "MUST decide concretely, not left to apply-time improvisation". The answer is **wrap it ourselves**, and the reasons are API-surface facts:

| LangGraph primitive | What it actually provides | Verdict for `Policies` |
|---|---|---|
| `RetryPolicy` (`langgraph.types.RetryPolicy`, passed as `add_node(..., retry_policy=...)`) | Real, and does bounded retry with `max_attempts` + exponential backoff + jitter. **But**: (1) the kwarg was `retry=` in ≤0.2.x and `retry_policy=` in 0.3+ — a version-unstable public surface for something we pin in `pyproject.toml`; (2) its default `retry_on` predicate retries only *specific* transport-ish exception types, **not** arbitrary adapter exceptions, so `maxRetries: 2` against a fake that raises `RuntimeError` would produce **1** invocation, not 3; (3) backoff/jitter are on by default, making "exactly N+1 invocations within a bounded wall clock" a property of *their* defaults | Rejected |
| Per-node timeout | **Does not exist.** There is no per-node timeout in LangGraph's public API. `Pregel.step_timeout` is per-*superstep*, async-only, and is an attribute poke rather than a documented option | Rejected — nothing to use |
| **Our own `_with_policies()` wrapper around each node coroutine** | ~25 lines; both knobs live in one place with one composition order we choose and test | **Chosen** |

**Rationale**: since there is provably no native per-node timeout, we must hand-roll `asyncio.wait_for` regardless. Splitting the two policy knobs across two mechanisms — timeout ours, retry theirs — would make the composition semantics (does the retry budget reset the timeout? does a timeout count as a retryable attempt?) an emergent property of a third party's defaults instead of a specification we own. `specs/flow-execution` requires *"maxRetries: 2 → the fake adapter is invoked exactly 3 times"*; that is a guarantee we must own to assert.

**Composition order (decided): the timeout is per *attempt*, inside the retry loop.**

```
for attempt in range(max_retries + 1):
    try:  await asyncio.wait_for(node_call(), timeout=timeout_s)
    except (TimeoutError, RetryableError):  continue
```

Consequence, stated plainly: a node's worst-case wall clock is `(maxRetries + 1) × timeoutMs`, i.e. **60s** under the schema defaults (`timeoutMs: 30000`, `maxRetries: 1`). The alternative — one timeout wrapping the whole retry loop — was **rejected** because it makes the invocation count timing-dependent (a slow first attempt could consume the entire budget and leave 1 invocation instead of 3), which would make the spec's own assertion flaky. The bound is documented, not hidden.

**Retryability is a property of the error, not the caller.** A deterministic failure must not be retried three times for nothing:

| Failure | Retryable? |
|---|---|
| Adapter raised (network, provider 5xx, arbitrary exception), HTTP-tool transport error or non-2xx, attempt timed out | **Yes** |
| Unknown node type, unknown provider, missing env var (`apiKeyEnvVar` names a variable that is not set), provider-config parse failure, unresolved `{{variable}}` placeholder | **No** — fail immediately |

**ADR-worthy** — "we adopted a framework and then deliberately did not use its retry feature" is exactly the decision a future reader will challenge.

### Decision: `execute()` grows keyword-only parameters; `standalone-runtime` keeps zero diffs

```python
def execute(
    flow_ir: FlowIr,
    *,
    input_text: str = "",
    input_audio: bytes | None = None,
    variables: Mapping[str, str] | None = None,
    session_id: str | None = None,
    adapters: AdapterRegistry | None = None,
) -> ExecutionResult: ...
```

| Option | Tradeoff | Verdict |
|--------|----------|---------|
| Add a new `execute_with_input(flow_ir, request)` function | Two entry points → two things that can drift → destroys the single-`execute` regression guard that is the ADR-0002 proof | Rejected |
| Carry input inside `FlowIr` | Requires a `flow.ir.schema.json` change (explicitly out of scope), and conflates the *program* with its *arguments* | Rejected |
| **Keyword-only params with defaults on the existing `execute`** | `execute()`'s signature string changes, so anything asserting on it literally would need updating (nothing does) | **Chosen** |

**Rationale**: `standalone_runtime.entrypoint.run_standalone()` calls `execute(flow_ir)` positionally. Keyword-only-with-defaults means that call still compiles and still runs — **zero source-file diffs in `apps/standalone-runtime`**, which is a hard success criterion. `inspect.signature(execute)` is compared only *between the two apps' import paths* (same object), so `test_regression_single_executor.py` stays green unmodified. `adapters=` is simultaneously the production default and the test DI seam, mirroring `init_observability(trace_exporter=...)`.

`input_audio` deserves its own note: it exists so `stt` nodes are genuinely executable and unit-testable, while **no audio field is added to `RunRequest`** (the schema-level enforcement `specs/run-endpoint` requires). The out-of-scope boundary is therefore enforced by the *wire schema*, not by crippling the engine.

### Decision: the engine is async internally; `execute()` stays synchronous

Node executors are `async def`, the graph is driven with `await compiled.ainvoke(...)`, and `execute()` is a thin blocking wrapper over a new `aexecute()`.

**Rationale**: `asyncio.wait_for` is the only way to *actually interrupt* a slow node. A synchronous engine could not implement `Policies.timeoutMs` at all — it could only measure elapsed time *after* the call returned, which is not a timeout. This is directly testable: a fake adapter that `await asyncio.sleep(1.0)` is cancelled at 50ms; a fake that `time.sleep(1.0)` would not be.

The blocking wrapper must survive being called from inside a running event loop (it is not today — `/run`'s handler is `def`, not `async def`, so Starlette runs it in a threadpool — but a future `async def` handler would otherwise deadlock `asyncio.run`):

```python
def _run_blocking(coro: Coroutine[Any, Any, T]) -> T:
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(coro)  # normal path: no loop on this thread
    # A loop is already running here. asyncio.run() would raise. Hand the
    # coroutine to a private thread WITH A COPY OF THE CURRENT CONTEXT, so
    # the OTel context attached by run.py survives the thread hop
    # (contextvars are NOT inherited by threads automatically).
    context = contextvars.copy_context()
    with ThreadPoolExecutor(max_workers=1) as pool:
        return pool.submit(lambda: context.run(asyncio.run, coro)).result()
```

> **Gotcha that will bite otherwise**: without `contextvars.copy_context()`, the threaded fallback silently loses the propagated `traceparent`, and `RunResult.traceId` would stop matching the caller's trace — a failure that no unit test catches unless it specifically exercises the fallback.

### Decision: `RunRequest.flowIr` is typed as a generic object, not a `$ref` to `FlowIr`

scaffold-monorepo's Architecture Decisions Changelog #2 forbids cross-package (and cross-file) JSON Schema `$ref`s — `scripts/codegen.mjs` switches `datamodel-code-generator` into modular/directory output the moment it sees one, which breaks the per-schema-then-merge pipeline every package uses. So `flowIr` is `{"type": "object"}`, generating `dict[str, Any] | None` on the Python side and `{ [k: string]: unknown }` on the TS side, and **the runtime re-validates it with `flow_schema.validate_flow_ir()` on ingress**. The type is loose; the *validation* is not.

Duplicating `flow.ir.schema.json` inline into `run-request.schema.json` was rejected outright — it is the exact drift the schema-as-source-of-truth pattern exists to prevent.

### Decision: upstream failures become `502` via a localized `try/catch`, not a global exception filter

`BadGatewayException` already extends `HttpException`, so Nest's built-in exception filter renders it as a `502` with a correct body — **no new filter is needed at all**. A global filter would additionally have to *guess* which `500`s originated from the runtime hop, which is ambient magic of exactly the kind `domain-persistence`'s design rejected (`@Global()` DB module, `AsyncLocalStorage` tenancy). One `try/catch` at the single call site is explicit, greppable, and locally verifiable.

`504 Gateway Timeout` for the timeout case specifically was considered and **rejected**: `specs/control-plane-crud` explicitly requires `502` for *"connection refused **or timeout**"*. Splitting them would fail the spec.

### Decision: three missing provider-config capabilities become real schema fields in THIS change (ADR-worthy)

`LlmProviderConfig.systemPrompt`, `TtsProviderConfig.model` (REQUIRED), `HttpToolProviderConfig.body`. Full diffs, codegen output, adapter reads, rejected alternatives and blast radius live in **§4a**; the tradeoff summary:

| Option | Tradeoff | Verdict |
|---|---|---|
| Adapter-level constants + undocumented conventions (`DEFAULT_TTS_MODEL`, a hardcoded request envelope, "user message only") | Keeps `proposal.md`'s "provider schemas Unchanged" line true. But `additionalProperties: false` means the author **cannot** override any of it — the workaround is a wall, not a placeholder, and for `llm` (the product's central node) "no system prompt" is a missing product capability, not a rough edge. | Rejected (this was the previous draft; **reversed** by user direction) |
| Loosen `additionalProperties` to let authors pass extension keys through | Destroys the entire value of the new write-path validation (§7): a typo'd key would sail through to execution time. | Rejected |
| **Three real schema properties + codegen regeneration** | Contradicts one line of the proposal; makes one previously-valid shape invalid (`tts` without `model`); adds a mandatory `codegen` step whose output is git-ignored and therefore invisible in review. | **Chosen** |

**Rationale**: the schema *is* the authoring surface — that is the whole premise of schema-as-source-of-truth plus fail-closed write-path validation. A capability that exists only inside adapter source is a capability the bot author does not have. The one breaking piece (`TtsProviderConfig.model`) costs five test fixtures **today** and a data migration **later**; the repo has zero persisted `tts` configs, so the window to take it for free is now.

## Component Map

```text
packages/flow-executor/
├── pyproject.toml                          # MOD — +langgraph, +openai, +httpx; +workspace deps
├── python/flow_executor/
│   ├── __init__.py                         # MOD — export aexecute, AdapterRegistry, Protocols
│   ├── executor.py                         # MOD — real execute()/aexecute(); stub docstring rewritten
│   ├── state.py                            # NEW — FlowState TypedDict + reducers + NodeTrace
│   ├── compiler.py                         # NEW — FlowIr -> StateGraph; policy wrapper; ExecutionContext
│   ├── errors.py                           # NEW — FlowExecutionError hierarchy + `retryable` flag
│   ├── tracing.py                          # NEW — span helpers + structured JSON logging
│   ├── config.py                           # NEW — provider-config coercion (schemaVersion injection)
│   ├── nodes/
│   │   ├── __init__.py                     # NEW — NODE_EXECUTORS dispatch table (6 kinds)
│   │   ├── chat_input.py  chat_output.py   # NEW
│   │   ├── llm.py  stt.py  tts.py          # NEW
│   │   └── http_tool.py                    # NEW
│   └── adapters/
│       ├── __init__.py                     # NEW — Protocols + AdapterRegistry + default registries
│       ├── openai_llm.py                   # NEW — AsyncOpenAI chat completions
│       ├── openai_stt.py                   # NEW — AsyncOpenAI audio.transcriptions
│       ├── openai_tts.py                   # NEW — AsyncOpenAI audio.speech
│       └── http_client.py                  # NEW — httpx.AsyncClient tool client
└── tests/
    ├── fakes.py                            # NEW — call-counting fake adapters + MockTransport
    ├── test_compiler.py  test_policies.py  # NEW
    ├── test_nodes_*.py  test_adapters.py   # NEW
    ├── test_tracing.py                     # NEW — in-memory SpanExporter assertions
    └── test_executor.py                    # MOD — stub assertions replaced

packages/shared-types/schemas/run-request.schema.json   # MOD — optional flowIr (+ regen TS/Pydantic)

packages/provider-contracts/                            # §4a — three real schema fields
├── schemas/llm-provider.schema.json         # MOD — +systemPrompt (optional)
├── schemas/tts-provider.schema.json         # MOD — +model (REQUIRED — breaking-if-used)
├── schemas/http-tool-provider.schema.json   # MOD — +body (optional, object|string|null)
├── src/generated/types.ts                   # REGEN — `pnpm turbo run codegen` output, NOT hand-edited
├── python/provider_contracts/generated/models.py  # REGEN — same
├── test/validators.test.ts                  # MOD — TTS fixtures gain `model`; +3 new cases
└── tests/test_validators.py                 # MOD — TTS fixtures gain `model`; +3 new cases

apps/runtime-api/app/
├── main.py                                 # MOD — init_observability() on startup; description
└── api/run.py                              # MOD — real execution; 501 -> 200; traceparent extract

apps/control-plane-api/
├── package.json                            # MOD — +@bot-genesis/provider-contracts (+node-definitions devDep)
├── src/bot-versions/
│   ├── node-config-validation.ts           # NEW — FlowNode.type -> provider-contracts validator
│   ├── runtime-client.service.ts           # NEW — fetch proxy; 502 translation
│   ├── trace-context.ts                    # NEW — traceparent forward-or-synthesize
│   ├── bot-versions.service.ts             # MOD — per-node config validation + run()
│   ├── bot-versions.controller.ts          # MOD — POST :version/run
│   ├── bot-versions.module.ts              # MOD — provide RuntimeClientService
│   └── dto/run-bot-version.dto.ts          # NEW
└── test/integration/run-proxy.int-spec.ts  # NEW
```

## 1. Shared State Schema (`state.py`)

`FlowIr` has no state model at all — this is the piece the compiler must invent. It is deliberately **flat and fixed** (not a per-flow generated shape): a fixed `TypedDict` is introspectable, type-checkable, and keeps node executors decoupled from each other.

```python
from __future__ import annotations

import operator
from typing import Annotated, Any, Literal, TypedDict


class NodeTrace(TypedDict):
    """One entry of ExecutionResult.node_traces. Shape is deliberately
    JSON-serializable end-to-end: it is emitted as a structured log line AND
    returned in the ExecutionResult, so it must never carry bytes or a
    provider SDK object. `value` is a SUMMARY, never raw audio.
    """

    node_id: str
    node_type: str
    status: Literal["success", "error"]
    attempts: int
    duration_ms: float
    error: str | None


def _last_write_wins(_left: Any, right: Any) -> Any:
    """Reducer for scalar channels.

    REQUIRED, not cosmetic: LangGraph raises InvalidUpdateError when more
    than one node writes the same un-reduced key within a single superstep.
    flow.ir.schema.json permits a fan-out (two edges leaving one port), so
    two nodes CAN legitimately write `current_text` concurrently. Without a
    reducer that is a hard crash; with it, the last write wins.

    Documented limitation: across a parallel fan-out, "last" is
    non-deterministic. Fan-out flows are therefore not recommended until the
    IR schema models joins explicitly. Linear flows (the MVP shape) are
    fully deterministic.
    """
    return right


def _merge_traces(
    left: dict[str, NodeTrace], right: dict[str, NodeTrace]
) -> dict[str, NodeTrace]:
    return {**left, **right}


class FlowState(TypedDict):
    """The channel set every node reads from and writes to.

    `current_text` is the running conversational value threaded through the
    flow: chat_input seeds it, stt overwrites it from audio, llm replaces it
    with the completion, http_tool replaces it with the serialized response,
    chat_output reads it. That single convention is what lets any of the 6
    node kinds be wired to any other without pairwise adapters.
    """

    input_text: str
    input_audio: bytes | None
    variables: dict[str, str]
    session_id: str
    current_text: Annotated[str, _last_write_wins]
    audio: Annotated[bytes | None, _last_write_wins]
    node_traces: Annotated[dict[str, NodeTrace], _merge_traces]
    failures: Annotated[list[str], operator.add]
```

> **Why `node_traces` also lives in an `ExecutionContext` (§2) and not only in state**: when a node raises after exhausting its retry budget, LangGraph aborts the whole graph run and `ainvoke` raises — the accumulated *state* is lost. The `ExecutionContext` is a plain mutable object closed over by every node function, so partial traces survive the abort and `ExecutionResult(status="error", node_traces=[...])` is genuinely populated rather than empty. The state channel is kept as well because it is what a successful run reads back.

## 2. The Compiler (`compiler.py`)

```python
from __future__ import annotations

import asyncio
import time
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable

from flow_schema import FlowIr, FlowNode
from langgraph.graph import END, START, StateGraph

from .adapters import AdapterRegistry
from .errors import CompilationError, NodeExecutionError, is_retryable
from .nodes import NODE_EXECUTORS
from .state import FlowState, NodeTrace
from .tracing import log_event, node_span

DEFAULT_TIMEOUT_MS = 30_000  # mirrors flow.ir.schema.json's policies default
DEFAULT_MAX_RETRIES = 1      # mirrors flow.ir.schema.json's policies default

#: LangGraph reserves these node names; a FlowNode.id colliding with one
#: would corrupt the graph rather than fail loudly, so we reject it.
RESERVED_NODE_NAMES = {START, END}


@dataclass
class ExecutionContext:
    """Per-execution, mutable, NOT part of LangGraph state — see state.py's
    note on why traces must survive an aborted ainvoke().
    """

    flow_id: str
    version: str
    #: The enclosing FlowIr's wire-contract version. Carried HERE rather than
    #: passing the whole FlowIr into every node, because it is the only thing a
    #: node executor needs from the enclosing flow: coerce_config() inherits it
    #: into the candidate provider config (§6/§7). One field, one purpose.
    schema_version: str
    session_id: str
    adapters: AdapterRegistry
    timeout_s: float
    max_retries: int
    traces: list[NodeTrace] = field(default_factory=list)


def _policies(flow_ir: FlowIr) -> tuple[float, int]:
    policies = flow_ir.policies
    timeout_ms = DEFAULT_TIMEOUT_MS if policies is None or policies.timeoutMs is None else policies.timeoutMs
    max_retries = DEFAULT_MAX_RETRIES if policies is None or policies.maxRetries is None else policies.maxRetries
    return timeout_ms / 1000.0, max_retries


NodeFn = Callable[[FlowState], Awaitable[dict[str, Any]]]


def _make_node_fn(node: FlowNode, flow_ir: FlowIr, ctx: ExecutionContext) -> NodeFn:
    """Wraps one FlowNode's executor with: a child span, the flow-global
    timeout+retry policy, structured logging, and trace recording.

    THIS is where Policies are enforced — not by LangGraph. See design.md's
    "Policies are enforced by our own wrapper" decision for why.
    """
    executor = NODE_EXECUTORS.get(node.type)

    async def node_fn(state: FlowState) -> dict[str, Any]:
        started = time.perf_counter()
        attempts = 0
        last_error: Exception | None = None

        with node_span(node, ctx) as span:
            # Unknown node type is NON-retryable and must not even enter the
            # retry loop: retrying a dispatch-table miss 3 times is pure waste.
            if executor is None:
                raise NodeExecutionError(
                    node_id=node.id,
                    message=f"unknown node type {node.type!r}",
                    retryable=False,
                )

            for attempt in range(ctx.max_retries + 1):
                attempts = attempt + 1
                span.set_attribute("flow.node.attempt", attempts)
                log_event("node.start", node_id=node.id, node_type=node.type, attempt=attempts, ctx=ctx)
                try:
                    # Timeout is PER ATTEMPT (inside the loop). Worst case per
                    # node is therefore (max_retries + 1) * timeoutMs — a
                    # documented, deliberate bound.
                    update = await asyncio.wait_for(
                        executor(node=node, state=state, ctx=ctx), timeout=ctx.timeout_s
                    )
                except (TimeoutError, Exception) as exc:  # noqa: B014 -- TimeoutError first for clarity
                    last_error = exc
                    if not is_retryable(exc) or attempt == ctx.max_retries:
                        break
                    log_event("node.retry", node_id=node.id, attempt=attempts, error=str(exc), ctx=ctx)
                    continue
                else:
                    duration_ms = (time.perf_counter() - started) * 1000
                    trace: NodeTrace = {
                        "node_id": node.id, "node_type": node.type, "status": "success",
                        "attempts": attempts, "duration_ms": duration_ms, "error": None,
                    }
                    ctx.traces.append(trace)
                    log_event("node.end", node_id=node.id, duration_ms=duration_ms, ctx=ctx)
                    return {**update, "node_traces": {node.id: trace}}

            duration_ms = (time.perf_counter() - started) * 1000
            message = str(last_error) if last_error else "node failed"
            ctx.traces.append({
                "node_id": node.id, "node_type": node.type, "status": "error",
                "attempts": attempts, "duration_ms": duration_ms, "error": message,
            })
            log_event("node.error", node_id=node.id, attempts=attempts, error=message, ctx=ctx)
            raise NodeExecutionError(node_id=node.id, message=message, retryable=False) from last_error

    # LangGraph keys nodes by the name passed to add_node, but a readable
    # __name__ makes its internal errors and any traceback point at the flow.
    node_fn.__name__ = f"flow_node__{node.id}"
    return node_fn


def compile_flow(flow_ir: FlowIr, ctx: ExecutionContext):
    """FlowIr -> compiled LangGraph. Raises CompilationError (never a raw
    LangGraph error) so executor.py has exactly one failure taxonomy to map.
    """
    if not flow_ir.nodes:
        # A flow that executes nothing is a misconfiguration, not a success.
        # Returning a fake-success empty result is the silent-placeholder
        # anti-pattern this codebase consistently rejects.
        raise CompilationError("flow has no executable nodes")

    ids = [n.id for n in flow_ir.nodes]
    if len(set(ids)) != len(ids):
        # flow.ir.schema.json does NOT enforce node-id uniqueness; duplicate
        # ids are schema-valid and would make add_node() blow up mid-build.
        raise CompilationError("duplicate FlowNode.id values")
    collisions = set(ids) & RESERVED_NODE_NAMES
    if collisions:
        raise CompilationError(f"FlowNode.id collides with a reserved LangGraph name: {sorted(collisions)}")

    builder = StateGraph(FlowState)
    for node in flow_ir.nodes:
        builder.add_node(node.id, _make_node_fn(node, flow_ir, ctx))

    known = set(ids)
    has_incoming: set[str] = set()
    has_outgoing: set[str] = set()
    for edge in flow_ir.edges:
        # NOTE the trailing underscore: `from` is a Python keyword, so the
        # generated Pydantic model is `from_` with alias "from".
        source, target = edge.from_.node, edge.to.node
        if source not in known or target not in known:
            raise CompilationError(f"edge references unknown node: {source} -> {target}")
        builder.add_edge(source, target)
        has_outgoing.add(source)
        has_incoming.add(target)

    entries = [i for i in ids if i not in has_incoming]
    if not entries:
        raise CompilationError("flow has no entry node (every node has an inbound edge — cycle?)")
    for entry in entries:
        builder.add_edge(START, entry)
    for terminal in (i for i in ids if i not in has_outgoing):
        builder.add_edge(terminal, END)

    return builder.compile()
```

**Invocation**: `.invoke()` vs `.stream()` — **`.ainvoke()`**, per the proposal's "single blocking response for v1". `.stream()`/`.astream()` is the seam token streaming will use later (`LlmProviderConfig.stream` is accepted by the schema and **documented as not yet honored**, not silently ignored). The recursion limit is pinned to `len(nodes) + 1` so a cyclic edge list — which `flow.ir.schema.json` does not forbid — fails fast and deterministically instead of spinning to LangGraph's default of 25.

```python
final_state = await compiled.ainvoke(initial_state, config={"recursion_limit": len(flow_ir.nodes) + 1})
```

## 3. `executor.py` — real `execute()` and result mapping

The module docstring keeps its historical context (why this package exists, the ADR-0002 argument, the regression guard) and **replaces** the "documented stub" and "open LangGraph question" paragraphs with a pointer to this design's LangGraph decision.

```python
async def aexecute(
    flow_ir: FlowIr,
    *,
    input_text: str = "",
    input_audio: bytes | None = None,
    variables: Mapping[str, str] | None = None,
    session_id: str | None = None,
    adapters: AdapterRegistry | None = None,
) -> ExecutionResult:
    timeout_s, max_retries = _policies(flow_ir)
    ctx = ExecutionContext(
        flow_id=flow_ir.flowId,
        version=flow_ir.version,
        schema_version=flow_ir.schemaVersion,
        session_id=session_id or str(uuid.uuid4()),
        adapters=adapters or default_registry(),
        timeout_s=timeout_s,
        max_retries=max_retries,
    )

    # The root span is opened BEFORE compilation so that a CompilationError
    # still yields a real trace_id — specs/flow-execution requires trace_id to
    # be populated on EVERY error path, not just execution failures.
    with flow_span(flow_ir, ctx) as root:
        trace_id = format(root.get_span_context().trace_id, "032x")
        try:
            compiled = compile_flow(flow_ir, ctx)
            final_state = await compiled.ainvoke(
                {
                    "input_text": input_text,
                    "input_audio": input_audio,
                    "variables": dict(variables or {}),
                    "session_id": ctx.session_id,
                    "current_text": input_text,
                    "audio": None,
                    "node_traces": {},
                    "failures": [],
                },
                config={"recursion_limit": len(flow_ir.nodes) + 1},
            )
        except Exception as exc:  # noqa: BLE001 -- error-as-value is the contract
            # THE contract: execute() never raises for a schema-valid FlowIr.
            # This includes GraphRecursionError (cyclic edges), CompilationError,
            # NodeExecutionError, and anything a provider SDK invents.
            root.set_status(Status(StatusCode.ERROR, str(exc)))
            log_event("flow.error", error=str(exc), ctx=ctx)
            return ExecutionResult(
                status="error", error=str(exc), trace_id=trace_id, node_traces=list(ctx.traces)
            )

    return ExecutionResult(
        status="success",
        output={"text": final_state.get("current_text", "")},
        trace_id=trace_id,
        node_traces=list(ctx.traces),
    )


def execute(flow_ir: FlowIr, **kwargs: Any) -> ExecutionResult:
    """Synchronous entry point. Signature is UNCHANGED positionally —
    `execute(flow_ir)` still works, which is why apps/standalone-runtime
    needs zero source diffs (ADR-0002).
    """
    return _run_blocking(aexecute(flow_ir, **kwargs))
```

`output={"text": ...}` is read from the terminal state's `current_text`, which `chat_output` is responsible for setting — this maps 1:1 onto `RunResult.output.text`, so `ExecutionResult`'s shape is genuinely unchanged.

## 4. Node Executors (`nodes/`)

One uniform signature makes the dispatch table trivially typed:

```python
class NodeExecutor(Protocol):
    async def __call__(
        self, *, node: FlowNode, state: FlowState, ctx: ExecutionContext
    ) -> dict[str, Any]: ...


NODE_EXECUTORS: dict[str, NodeExecutor] = {
    "chat_input": execute_chat_input,
    "llm": execute_llm,
    "http_tool": execute_http_tool,
    "stt": execute_stt,
    "tts": execute_tts,
    "chat_output": execute_chat_output,
}
```

| Node | Reads | Writes | Notes |
|---|---|---|---|
| `chat_input` | `state["input_text"]` | `current_text` | No provider, no config contract. |
| `llm` | `current_text`, `config.systemPrompt` | `current_text` | `config.systemPrompt` (optional, real schema field — §4a-A) becomes a leading `system` message; `current_text` becomes the single `user` message. |
| `stt` | `state["input_audio"]` | `current_text` | Errors (non-retryable) if `input_audio is None` — which is always the case via `/run`, by design. |
| `tts` | `current_text`, `config.model` | `audio` | `config.model` is a REQUIRED real schema field (§4a-B) — no adapter-level default model. `current_text` is left untouched so a `tts` node mid-flow does not erase the text. |
| `http_tool` | `current_text`, `variables`, `config.body` | `current_text` | Request body comes from `config.body` (real schema field — §4a-C), not from a hardcoded envelope. Response serialized back into `current_text` so a downstream `llm` receives something usable. |
| `chat_output` | `current_text` | `current_text` (identity) | Terminal marker; its trace entry is what makes the final output attributable. |

**Three real schema gaps were found while designing these. All three are CLOSED IN THIS CHANGE with real schema fields — see §4a.** The earlier draft of this design filled them with adapter-level constants and undocumented conventions (`DEFAULT_TTS_MODEL`, a hardcoded `{"text": ..., "variables": ...}` request envelope, "send `current_text` as the only user message"). Those workarounds are **removed**: they put product-level authoring decisions inside adapter source code where the bot author cannot see or change them, and `additionalProperties: false` made them impossible for an author to override.

`{{variable}}` substitution (http_tool only) resolves against `state["variables"]` plus the built-ins `{{input}}` and `{{text}}`, and applies to **`url`, `headers` and now `body`** (§4a-C). An **unresolved placeholder is a non-retryable error**, never a silent empty string — fail closed, matching the write-path validation philosophy.

## 4a. Provider-Schema Additions — the three gaps, closed

Three properties, on three of the four provider schemas. The unifying rule: **a capability the adapter needs must be expressible by the bot author, in the config, or it does not exist.** Because all four schemas are `additionalProperties: false` (§7), there is no "the author can just put it in `config` for now" escape hatch — the schema *is* the authoring surface.

Casing convention, verified against the existing files before writing a single property: **all four schemas use camelCase property names** (`schemaVersion`, `maxTokens`, `apiKeyEnvVar`, `sampleRateHz`, `speakingRate`, `timeoutMs`, `authEnvVar`), and `scripts/codegen.mjs` invokes `datamodel-codegen` **without** `--snake-case-field`, so the generated Pydantic models keep the camelCase names verbatim (`LlmProviderConfig.maxTokens`, not `max_tokens`). The three new fields are therefore `systemPrompt`, `model`, `body` on **both** language sides — no aliasing, no `populate_by_name`, no per-language divergence.

### 4a-A. `llm-provider.schema.json` — `systemPrompt` (OPTIONAL, purely additive)

```diff
   "type": "object",
   "additionalProperties": false,
   "required": ["schemaVersion", "provider", "model"],
   "properties": {
@@
     "model": {
       "type": "string",
       "minLength": 1,
       "description": "Provider-specific model identifier, e.g. gpt-4.1, claude-3-7-sonnet."
     },
+    "systemPrompt": {
+      "type": "string",
+      "minLength": 1,
+      "description": "Static system instruction sent as the leading `system` message of every completion. Omit for no system message. This is the bot author's persona/instruction surface; it is NOT a template — {{variable}} placeholders are not substituted here in this change (see design.md §4a-A on why prompt-injection makes that a deliberate follow-up)."
+    },
     "temperature": { … },
```

`required` is **unchanged**. `additionalProperties` stays `false`. `minLength: 1` matches every other free-form string in the four schemas (`provider`, `model`, `voice`, `apiKeyEnvVar`) — an empty system prompt would otherwise become an empty `system` message, which is noise sent to the provider on every call. **No `maxLength`**: this string is author-supplied at write time and persisted, not attacker-supplied per request (that is `RunInputDto.text`, which *is* bounded at 32 000 in §11), and a length ceiling we guess wrong is a 400 the author has no way around.

**Regenerated shapes:**

```ts
// packages/provider-contracts/src/generated/types.ts
export interface LlmProviderConfig {
  schemaVersion: "2026-01";
  provider: string;
  model: string;
  /** Static system instruction sent as the leading `system` message … */
  systemPrompt?: string;
  temperature?: number;
  // …unchanged…
}
```

```python
# packages/provider-contracts/python/provider_contracts/generated/models.py
class LlmProviderConfig(BaseModel):
    model_config = ConfigDict(extra='forbid')
    schemaVersion: Literal['2026-01']
    provider: constr(min_length=1) = Field(...)
    model: constr(min_length=1) = Field(...)
    systemPrompt: constr(min_length=1) | None = Field(None, description='Static system instruction …')
    # …unchanged…
```

**Adapter/node change** — this replaces "the `llm` executor sends a single user message built from `current_text`":

```python
# nodes/llm.py
async def execute_llm(*, node: FlowNode, state: FlowState, ctx: ExecutionContext) -> dict[str, Any]:
    config = coerce_config(node, ctx, LlmProviderConfig)
    adapter = ctx.adapters.llm.get(config.provider)
    if adapter is None:
        raise ProviderNotFoundError(f"no LLM adapter registered for provider {config.provider!r}", retryable=False)

    # REAL FIELD READ — no convention, no adapter-level constant. `systemPrompt`
    # is optional, so "no system message" stays a first-class, valid shape:
    # the messages list is [user] when it is unset and [system, user] when set.
    messages: list[ChatMessage] = []
    if config.systemPrompt:
        messages.append({"role": "system", "content": config.systemPrompt})
    messages.append({"role": "user", "content": state["current_text"]})

    return {"current_text": await adapter.complete(messages, config)}
```

`OpenAiLlmAdapter.complete()` is **unchanged** — its signature already took `messages: list[ChatMessage]`, so the system message flows through with zero adapter diff. That is the payoff of having put message assembly in the node and message *transmission* in the adapter.

**Is a `messages` / conversation-history field also needed for the MVP? No — and not merely for scope reasons.** Two independent arguments, the second decisive:

| Candidate | Verdict |
|---|---|
| `systemPrompt` (static, author-owned) | **Chosen.** Combined with `chat_input`'s per-request text, it fully covers the MVP's single-turn scope. |
| `messages: [{role, content}]` array on `LlmProviderConfig` | **Rejected — category error.** `LlmProviderConfig` is the *node's design-time configuration*, persisted immutably on a `BotVersion`. Conversation history is *per-execution runtime data*. Putting history in the provider config would mean the same stored bytes carry both the program and one particular conversation's arguments — precisely the conflation this design already rejected for `FlowIr` ("Carry input inside `FlowIr`", §Architecture Decisions). When multi-turn arrives it belongs in `FlowState` + `RunRequest`, not here. |
| `promptTemplate` with `{{variable}}` substitution | **Rejected for this change.** Substitution today is scoped to `http_tool` exactly (`url`/`headers`/`body`). Extending it to LLM prompts means `variables` — which arrive from the **API caller**, not the bot author — get spliced into the system instruction. That is a prompt-injection surface, and it deserves a deliberate decision (allowlisting? escaping? a separate `templateVariables` set?), not a drive-by extension. Follow-up. |

Scope confirmation, read from `proposal.md`'s Out of Scope: **token streaming** is explicitly out ("single blocking response for v1"), and there is **no persisted execution log and no session store** ("Persisted/queryable execution-log tables… out of scope"). `session_id` exists and is threaded through `FlowState`, but nothing persists per-session turns — so there is literally no store a `messages` array could be *read from*. Multi-turn is unbuildable in this change regardless of schema shape. Confirmed: do not over-build.

### 4a-B. `tts-provider.schema.json` — `model` (REQUIRED — **breaking-if-used**)

```diff
   "type": "object",
   "additionalProperties": false,
-  "required": ["schemaVersion", "provider", "voice"],
+  "required": ["schemaVersion", "provider", "model", "voice"],
   "properties": {
     "schemaVersion": { "const": "2026-01" },
     "provider": {
       "type": "string",
       "minLength": 1,
       "description": "Provider id, e.g. openai, elevenlabs, azure-tts."
     },
+    "model": {
+      "type": "string",
+      "minLength": 1,
+      "description": "Provider-specific synthesis model identifier, e.g. tts-1, tts-1-hd, gpt-4o-mini-tts (openai) or eleven_multilingual_v2 (elevenlabs). REQUIRED and deliberately WITHOUT a default: every real TTS API requires a model, and the available models differ in price and quality, so the choice belongs to the bot author rather than to a constant buried in an adapter."
+    },
     "voice": { … },
```

**No `default` keyword.** That is the load-bearing half of the decision, not an omission.

| Option | Tradeoff | Verdict |
|---|---|---|
| **REQUIRED, no `default`** | Any TTS config that omits `model` — including three existing test fixtures — now fails validation where it previously passed. Breaking-if-used, audited below. | **Chosen** |
| OPTIONAL with `"default": "tts-1"` | JSON Schema `default` is **annotation-only**: Ajv does not inject it (the repo's validators do not enable `useDefaults`), while `datamodel-code-generator` *does* turn it into a Pydantic field default. The two language sides would then disagree about what a `model`-less config *means* — TS sees `undefined`, Python sees `"tts-1"`. That asymmetry already exists benignly for `format`/`speakingRate`; making it govern **which paid model gets billed** is not benign. | Rejected |
| OPTIONAL, adapter picks (the previous draft's `DEFAULT_TTS_MODEL`) | The exact thing this amendment exists to delete. The author cannot see the choice, cannot change it, and a version bump of the adapter silently re-prices their bot. | Rejected |

**Justification for REQUIRED, in the order that actually decided it:**

1. **The real API requires it.** `AsyncOpenAI().audio.speech.create(model=..., voice=..., input=...)` — `model` is a mandatory parameter, not an optional one. A config that cannot express a mandatory API parameter is an incomplete contract. This is not OpenAI-specific over-fitting either: ElevenLabs' synthesis endpoint takes `model_id` (`eleven_multilingual_v2`, `eleven_turbo_v2_5`), so the field generalizes to the other providers the schema's own description names.
2. **Consistency inside `provider-contracts` points the same way.** `LlmProviderConfig` already has `model` **required**. Making TTS's `model` required makes three of the four schemas agree; it is `SttProviderConfig.model` (optional, adapter-defaulted to `whisper-1`) that is the outlier — see the asymmetry note below.
3. **Fail-closed is this project's stated philosophy**, and this change's whole control-plane half exists to *narrow* what is accepted at write time. A silent default is the opposite: it makes an under-specified config look fine until an invoice or an audio-quality complaint arrives. `tts-1` vs `tts-1-hd` is roughly a 2× price difference; `gpt-4o-mini-tts` differs again in both price and voice character. There is no defensible "obviously correct" default to pick.

**Knowingly-accepted asymmetry: `SttProviderConfig.model` stays OPTIONAL** with the adapter's `whisper-1` fallback (§5). This *is* an inconsistency and it is accepted rather than missed. Rationale: the user's directive named three gaps, and making STT's `model` required would widen the breaking surface beyond the mandate for a field whose default is far less consequential (a transcription model choice, not a per-character billing tier, and OpenAI has effectively had one). It is logged as a follow-up so the next reader sees a decision rather than an oversight.

**Regenerated shapes** — note `model` is now non-optional on both sides:

```ts
export interface TtsProviderConfig {
  schemaVersion: "2026-01";
  provider: string;
  /** Provider-specific synthesis model identifier, e.g. tts-1, tts-1-hd … */
  model: string;          // NOT `model?:` — this is the breaking part
  voice: string;
  language?: string;
  format?: "mp3" | "wav" | "ogg" | "pcm";
  speakingRate?: number;
  apiKeyEnvVar?: string;
}
```

```python
class TtsProviderConfig(BaseModel):
    model_config = ConfigDict(extra='forbid')
    schemaVersion: Literal['2026-01']
    provider: constr(min_length=1) = Field(..., description='Provider id, e.g. openai, elevenlabs, azure-tts.')
    model: constr(min_length=1) = Field(..., description='Provider-specific synthesis model identifier …')
    voice: constr(min_length=1) = Field(...)
    # …unchanged…
```

> **Pydantic gotcha, checked rather than assumed**: a field named exactly `model` on a `BaseModel` is fine. Pydantic v2's `protected_namespaces` default is `('model_',)` — it guards the `model_` *prefix* (`model_config`, `model_validate`, `model_dump`), and bare `model` does not match it. Proof by existing code: `LlmProviderConfig.model` and `SttProviderConfig.model` already exist and their tests pass. No `ConfigDict(protected_namespaces=())` needed.

**Blast radius, audited by reading the fixtures rather than guessing** — this is the "breaking-if-used" accounting the task demands:

| Fixture | Has `model`? | Effect | Fix |
|---|---|---|---|
| `tests/test_validators.py` `TestTtsProviderConfig::test_accepts_valid_config` | **No** | **FAILS** — asserts `valid is True`, now `False` | add `"model": "eleven_multilingual_v2"` |
| `tests/test_validators.py` `TestTtsProviderConfig::test_pydantic_round_trip` | **No** | **FAILS** — gate assertion, then `model_validate` would raise | same |
| `tests/test_validators.py` `TestTtsProviderConfig::test_rejects_invalid_format_enum` | **No** | **Passes for the WRONG reason** — it asserts `valid is False`, which now holds because `model` is missing, so it no longer proves anything about the `format` enum. A silently-degraded test is worse than a failing one. | add `"model": …` so the *only* violation is `format: "flac"` |
| `test/validators.test.ts` `validateTtsProviderConfig › accepts a valid TTS config` | **No** | **FAILS** | add `model: "eleven_multilingual_v2"` |
| `test/validators.test.ts` `validateTtsProviderConfig › rejects an invalid audio format enum value` | **No** | **Passes for the WRONG reason** (same as above) | same fix |
| Everything else in the repo | — | **No impact.** Audited: `apps/control-plane-api`'s `harness.ts#validFlowIr` and `bot-versions.service.spec.ts#VALID_FLOW_IR` contain only `chat_input`/`chat_output` nodes with `config: {}`; `examples/basic-voice-bot/flows/` is an empty placeholder README with no `flow.ir.json`; `packages/node-definitions` references `TtsProviderConfig` only as a human-readable `configContract` **string**, so nothing dispatches or constructs it; no TS source anywhere constructs a `TtsProviderConfig` object literal, so the non-optional `model` causes **zero** typecheck breakage. | — |

**No stored data is affected**, and this is the reason the breaking change is shippable at all: the new validation is **write-path only** (`create()`), and `additionalProperties`/`required` are never re-evaluated against existing `BotVersion` rows. A `tts` node persisted before this change keeps working; only a *new* `BotVersion` submission must carry `model`. And per the §7 audit, no `tts` node has ever been persisted by any fixture or example in this repo.

**Adapter change** (replaces the `DEFAULT_MODEL` constant — see §5 for the full updated adapter):

```python
model=config.model,   # REQUIRED field: never None, no fallback constant
```

### 4a-C. `http-tool-provider.schema.json` — `body` (OPTIONAL, three-typed)

```diff
   "type": "object",
   "additionalProperties": false,
   "required": ["schemaVersion", "method", "url"],
   "properties": {
@@
     "headers": { … },
+    "body": {
+      "type": ["object", "string", "null"],
+      "description": "Request body. An OBJECT is serialized with JSON and sent with `Content-Type: application/json` unless the author set that header explicitly. A STRING is sent verbatim as the raw body (default `Content-Type: text/plain; charset=utf-8`, again overridable via headers) — use it for form-encoded, XML or any non-JSON payload. Omitted or null means no body, which is the correct shape for GET. String values at any depth (and the whole string form) may contain {{variable}} placeholders resolved at execution time, exactly like `url` and `headers`."
+    },
     "timeoutMs": { … },
```

`required` is **unchanged** — GET has no body, so the field must be optional or every GET tool would break.

**Why `["object", "string", "null"]` and not something narrower or wider:**

| Option | Tradeoff | Verdict |
|---|---|---|
| **`["object", "string", "null"]`** | Covers the two real cases (structured JSON, opaque raw payload) plus an explicit "no body". Generates a clean 3-way union on both sides. | **Chosen** |
| `{"type": "object"}` only | Cannot express `application/x-www-form-urlencoded`, XML, or a plain-text webhook — all of which the PRD's generic "herramientas" node is supposed to reach. | Rejected |
| Adding `"array"` to the union | A top-level JSON array body is legitimate, but the string form already covers it (`"[1,2]"` + an explicit `Content-Type`), and every added branch widens the generated union and the adapter's type-dispatch for a case no MVP flow needs. Deliberately excluded; escape hatch documented. | Rejected (documented, not overlooked) |
| Dropping `"null"` from the union | **Actively harmful.** With `additionalProperties: false`, a canvas→IR compiler or a studio form that always emits every known key would send `"body": null` for a GET node and get a **400** — the exact class of write-path rejection §7 warns about. Including `"null"` makes "explicitly no body" a valid, expressible shape. Absent and `null` both parse to Python `None`, so the adapter has one code path, not two. | Rejected |
| A conditional constraint (`if method in [GET] then body must be null`) | Would catch GET-with-a-body at **write** time, which is genuinely better than at execution time. But `if`/`then`/`allOf` is exactly the kind of keyword this package's `scripts/codegen.mjs` is documented as fragile against (its `$ref` prohibition exists for the same reason: `datamodel-code-generator` and `json-schema-to-typescript` both degrade on composition keywords, and this script does per-schema-generate-then-textually-merge). Trading a *reliable* build for an *earlier* error is the wrong trade. Enforced in the adapter instead (below). | Rejected |

**Regenerated shapes — VERIFY at apply time, do not trust these strings blindly:**

```ts
export interface HttpToolProviderConfig {
  schemaVersion: "2026-01";
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  url: string;
  headers?: { [k: string]: string };
  /** Request body. An OBJECT is serialized with JSON … */
  body?: { [k: string]: unknown } | string | null;
  timeoutMs?: number;
  authEnvVar?: string;
}
```

```python
class HttpToolProviderConfig(BaseModel):
    model_config = ConfigDict(extra='forbid')
    # …unchanged…
    headers: dict[str, str] | None = Field({}, description='Static header map. …')
    body: dict[str, Any] | str | None = Field(None, description='Request body. …')
    timeoutMs: conint(ge=0) | None = 10000
```

> **Apply-time verification required, with the fallback pre-decided.** A `"type"` **array** is the only genuinely novel JSON Schema construct in this amendment — the other two additions are plain optional/required strings whose codegen output is proven by the existing `apiKeyEnvVar`/`voice` fields. Two things to check against the *pinned* generators (`json-schema-to-typescript` in `package.json`, `datamodel-code-generator==0.26.3` in `scripts/codegen.mjs`):
> 1. **Does either generator hoist a named type** (`Body`, `HttpToolProviderConfigBody`) instead of inlining the union? If Python does, `codegen.mjs`'s existing `renameCollisions()` already prefixes it to `HttpToolProviderBody` on collision, and stray generated helper names are **harmless** because `python/provider_contracts/__init__.py` re-exports only the four config models by name — a hoisted class is never part of the public surface. If TypeScript does, it is likewise additive (the file is `export *`-ed wholesale).
> 2. **Does the Python side need `from typing import Any`?** `dict[str, Any]` does. `codegen.mjs`'s import merger allowlists exactly `__future__` / `typing` / `pydantic` / `enum`, and `typing` is in it — so an emitted `from typing import Any` is preserved and merged with the existing `from typing import Literal`. This is checked rather than assumed because a dropped import would be an `ImportError` at package import time, breaking every consumer at once.
>
> The verification is a **read of the regenerated files**, not a guess — the whole point of `codegen` being a real `dependsOn` of `build`/`test` in `turbo.json` is that the generated text is inspectable before anything depends on it.

**Adapter serialization rules (decided, exhaustive):**

| `config.body` | Wire body | `Content-Type` |
|---|---|---|
| absent / `null` | none | not set by us |
| `dict` | `json.dumps(resolved_body)` | `application/json` — **unless** the author set a `Content-Type` (any casing) in `config.headers`, in which case the author wins |
| `str` | the resolved string, UTF-8 encoded, **verbatim** | `text/plain; charset=utf-8` — same author-override rule |

Two notes on that table, because both are the kind of thing a reviewer should push on:

- **Author-set headers always win.** `config.headers` is explicit, author-written config; a content type we infer is a convenience. Silently overriding an explicit `Content-Type: application/x-www-form-urlencoded` with `application/json` would make the config lie about what it does.
- **Yes, `text/plain; charset=utf-8` is a default — and yes, §4a-B just argued against silent defaults.** The distinction is real, not special pleading: the TTS `model` default would silently choose *which paid model bills the author*, is invisible in the result, and has no standards-blessed answer. A content type for an opaque string body has an obvious HTTP-standard answer, is fully overridable by one header the author already knows how to set, and getting it wrong produces an *immediately visible* non-2xx from the target server rather than a silent cost. Different failure modes justify different defaults.

**Method/body coherence — enforced in the adapter, fail-closed:**

```python
# nodes/http_tool.py
BODYLESS_METHODS = {"GET"}

if config.body is not None and config.method.value in BODYLESS_METHODS:
    # NON-retryable: this is a misconfiguration, not a transport failure.
    # Silently DROPPING the body would be worse — the flow would appear to
    # work while sending nothing. DELETE is deliberately absent from this set:
    # RFC 9110 permits a DELETE body (semantics undefined), whereas GET bodies
    # are actively mishandled by proxies and many servers.
    raise ConfigValidationError(
        f"node {node.id!r}: body is not permitted with method {config.method.value}",
        retryable=False,
    )
```

**`{{variable}}` substitution extended to the body.** The same resolver already designed for `url`/`headers` gains one recursive walk:

```python
_PLACEHOLDER = re.compile(r"\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}")


def resolve_placeholders(value: str, scope: Mapping[str, str], *, where: str) -> str:
    """Substitutes {{name}} against `scope`. An UNRESOLVED placeholder is a
    non-retryable error, never a silent empty string — identical semantics to
    url/headers, which is the whole point of reusing this function.
    `where` names the site (e.g. "body.items[0].sku") so the error is actionable.
    """
    def _sub(match: re.Match[str]) -> str:
        name = match.group(1)
        try:
            return scope[name]
        except KeyError:
            raise UnresolvedVariableError(
                f"unresolved placeholder {{{{{name}}}}} in {where}", retryable=False
            ) from None
    return _PLACEHOLDER.sub(_sub, value)


def resolve_body(body: dict[str, Any] | str | None, scope: Mapping[str, str], *, path: str = "body") -> Any:
    """Walks the body substituting placeholders in every STRING VALUE at any
    depth. Object KEYS are deliberately left alone: substituting into keys can
    collapse two distinct keys into one, silently discarding data, and no
    real use case needs it. Numbers, booleans and null pass through untouched.
    """
    if body is None:
        return None
    if isinstance(body, str):
        return resolve_placeholders(body, scope, where=path)
    if isinstance(body, dict):
        return {k: resolve_body(v, scope, path=f"{path}.{k}") for k, v in body.items()}
    if isinstance(body, list):   # nested arrays inside an object body are valid JSON
        return [resolve_body(v, scope, path=f"{path}[{i}]") for i, v in enumerate(body)]
    return body
```

The substitution `scope` is `{**state["variables"], "input": state["input_text"], "text": state["current_text"]}` — identical for `url`, `headers` and `body`, so `{"message": "{{text}}"}` is the direct, author-visible replacement for the deleted `{"text": current_text, "variables": {...}}` envelope.

> **Two gotchas worth stating before they are discovered in production.**
> 1. **Substituted values are always strings.** `{"count": "{{n}}"}` sends `"5"`, not `5`. This is honest rather than lossy: `RunRequest.variables` is typed `Record<string, string>` / `dict[str, str]` at the wire, so there is no integer to preserve. An author who needs a numeric body field must send a literal (`{"count": 5}`), which the walker passes through untouched.
> 2. **A placeholder inside a *string* body is NOT JSON-escaped by us, by necessity.** An author who hand-writes a JSON document as a string body and interpolates a value containing `"` produces malformed JSON. We cannot fix this in general — a string body may be XML, form-encoded, or anything else, so there is no correct escaping to apply. The mitigation is the **object** body form, where `json.dumps` escapes correctly by construction, and it is what the schema description steers authors toward. Documented, not silently broken.

### 4a-D. Codegen + regression obligations — **explicit instructions for `sdd-tasks`**

These three schema edits are **not** self-contained JSON edits. `packages/provider-contracts`' generated TS and Pydantic artifacts are the actual consumed surface, and they are **git-ignored, build-time outputs** — nothing works until they are regenerated. The task list MUST contain the following as **first-class, separately-checkable tasks**, in this order, and must not fold them into "edit the schemas":

1. **Edit the three schema files** (`llm-provider.schema.json`, `tts-provider.schema.json`, `http-tool-provider.schema.json`) exactly as diffed in §4a-A/B/C. `stt-provider.schema.json` is **untouched**.
2. **Run a real regeneration**: `pnpm turbo run codegen --filter=@bot-genesis/provider-contracts` (or `pnpm --filter @bot-genesis/provider-contracts codegen`). This regenerates **both** targets in one invocation — `src/generated/types.ts` **and** `python/provider_contracts/generated/models.py`. **Do not hand-write either file**; both carry an `AUTO-GENERATED … DO NOT EDIT BY HAND` banner, and the Python side additionally requires `uv` on PATH because `scripts/codegen.mjs` shells out to `uv run --with datamodel-code-generator==0.26.3`. A task that "updates the generated types" by editing them is a **failed** task.
3. **Read the regenerated output and verify it against §4a's predicted shapes** — specifically the two `body` questions flagged in §4a-C (hoisted named type? `from typing import Any` preserved through `codegen.mjs`'s import merger?). If reality differs from the prediction, the *design's* snippets are what is wrong; adjust and note it, do not force the generator.
4. **Update the five existing TTS fixtures** listed in §4a-B's blast-radius table — including the two that would otherwise keep passing for the wrong reason. This is the `model`-is-REQUIRED breaking-if-used consequence, and it is the only place in this change where a previously-valid input becomes invalid.
5. **Add the new contract cases** (§13's "Contract (TS+Py)" row): `systemPrompt` present and absent both valid; `model`-less TTS rejected with `missingProperty === "model"`; `body` valid as object, as string, and as `null`.
6. **Re-run the full `provider-contracts` suite on both sides** — `pnpm --filter @bot-genesis/provider-contracts test` and the pytest suite — and confirm the *only* failures encountered were the five known TTS fixtures from step 4. **Any other failure means an addition was not as backward-compatible as designed** and must be investigated, not patched away by editing the assertion. Concretely: `systemPrompt` and `body` are optional and carry **no `default` keyword**, so no previously-valid config changes meaning or parse result; `model` on TTS is the single deliberate exception.
7. **Re-run the downstream suites that consume these models**: `packages/flow-executor` and `apps/control-plane-api` (whose `findNodeConfigViolation` dispatches to the regenerated validators). `codegen` is already a `dependsOn` of `build`/`test`/`typecheck` in root `turbo.json` with `schemas/**` declared as an input, so Turborepo re-runs it by content hash automatically — but the *ordering* above still matters for a human working locally.

> **Why this deserves its own tasks rather than a footnote**: the generated files are `.gitignore`d build artifacts. A reviewer reading the diff sees three small JSON edits and nothing else — the entire type surface of four models changing is invisible in the patch. The regeneration and the re-run are the only evidence the change is coherent.

## 5. Adapter Protocols + Registry (`adapters/`)

```python
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal, Mapping, Protocol, TypedDict, runtime_checkable

from provider_contracts import (
    HttpToolProviderConfig, LlmProviderConfig, SttProviderConfig, TtsProviderConfig,
)


class ChatMessage(TypedDict):
    role: Literal["system", "user", "assistant"]
    content: str


@runtime_checkable
class LlmAdapter(Protocol):
    async def complete(
        self, messages: list[ChatMessage], config: LlmProviderConfig
    ) -> str: ...


@runtime_checkable
class SttAdapter(Protocol):
    async def transcribe(self, audio: bytes, config: SttProviderConfig) -> str: ...


@runtime_checkable
class TtsAdapter(Protocol):
    async def synthesize(self, text: str, config: TtsProviderConfig) -> bytes: ...


@runtime_checkable
class HttpToolClient(Protocol):
    async def call(
        self, config: HttpToolProviderConfig, *, url: str, headers: Mapping[str, str], body: object | None
    ) -> tuple[int, str]: ...


@dataclass(frozen=True)
class AdapterRegistry:
    """The DI seam. Mirrors observability's `init_observability(trace_exporter=...)`
    pattern exactly: one optional constructor-ish argument that production
    callers omit and tests supply.

    Registries are keyed by `config.provider`, so adding a second provider is
    purely additive — the compiler and node executors do not change.
    """

    llm: Mapping[str, LlmAdapter] = field(default_factory=lambda: dict(DEFAULT_LLM_ADAPTERS))
    stt: Mapping[str, SttAdapter] = field(default_factory=lambda: dict(DEFAULT_STT_ADAPTERS))
    tts: Mapping[str, TtsAdapter] = field(default_factory=lambda: dict(DEFAULT_TTS_ADAPTERS))
    http: HttpToolClient = field(default_factory=lambda: HttpxToolClient())


DEFAULT_LLM_ADAPTERS: dict[str, LlmAdapter] = {"openai": OpenAiLlmAdapter()}
DEFAULT_STT_ADAPTERS: dict[str, SttAdapter] = {"openai": OpenAiSttAdapter()}
DEFAULT_TTS_ADAPTERS: dict[str, TtsAdapter] = {"openai": OpenAiTtsAdapter()}
```

Resolution inside a node executor, with the unknown-provider path non-retryable:

```python
adapter = ctx.adapters.llm.get(config.provider)
if adapter is None:
    raise ProviderNotFoundError(f"no LLM adapter registered for provider {config.provider!r}", retryable=False)
```

### Secret resolution (ADR-0009)

```python
DEFAULT_OPENAI_KEY_ENV_VAR = "OPENAI_API_KEY"


def resolve_secret(env_var_name: str | None, *, default: str) -> str:
    """`apiKeyEnvVar` is OPTIONAL in all three provider schemas, so a default
    NAME (never a value) is required for the config to be usable at all.

    Raises with the NAME on failure. The value is never returned into a log,
    a span attribute, an ExecutionResult, or an exception message — the only
    string that can ever escape here is the variable's name, which is public
    by construction (it ships in manifest.requiredEnv).
    """
    name = env_var_name or default
    try:
        return os.environ[name]
    except KeyError:
        raise MissingSecretError(f"environment variable {name!r} is not set", retryable=False) from None
```

### The real `openai` implementations

```python
class OpenAiLlmAdapter:
    async def complete(self, messages: list[ChatMessage], config: LlmProviderConfig) -> str:
        client = AsyncOpenAI(
            api_key=resolve_secret(config.apiKeyEnvVar, default=DEFAULT_OPENAI_KEY_ENV_VAR),
            base_url=str(config.baseUrl) if config.baseUrl else None,
        )
        # NOTE: `stream` is deliberately NOT passed. LlmProviderConfig.stream is
        # accepted by the schema but not honored in v1 (proposal: "documented,
        # not silently ignored") — token streaming is the .astream() seam.
        response = await client.chat.completions.create(
            model=config.model,
            messages=[dict(m) for m in messages],
            temperature=config.temperature,
            max_tokens=config.maxTokens,
            top_p=config.topP,
        )
        return response.choices[0].message.content or ""


class OpenAiSttAdapter:
    DEFAULT_MODEL = "whisper-1"  # SttProviderConfig.model is optional

    async def transcribe(self, audio: bytes, config: SttProviderConfig) -> str:
        client = AsyncOpenAI(api_key=resolve_secret(config.apiKeyEnvVar, default=DEFAULT_OPENAI_KEY_ENV_VAR))
        # The SDK's `file` param accepts a (filename, bytes, content_type)
        # tuple — no temp file on disk, which matters for a stateless runtime.
        response = await client.audio.transcriptions.create(
            model=config.model or self.DEFAULT_MODEL,
            file=("audio.wav", audio, "audio/wav"),
            language=config.language,
        )
        return response.text


class OpenAiTtsAdapter:
    # NO DEFAULT_MODEL constant. TtsProviderConfig.model is a REQUIRED schema
    # field (§4a-B), so it is never None and there is nothing to fall back to.
    # The previous draft's `DEFAULT_MODEL = "gpt-4o-mini-tts"` is DELETED: it
    # made a billing-relevant choice on the author's behalf, invisibly.

    async def synthesize(self, text: str, config: TtsProviderConfig) -> bytes:
        client = AsyncOpenAI(api_key=resolve_secret(config.apiKeyEnvVar, default=DEFAULT_OPENAI_KEY_ENV_VAR))
        response = await client.audio.speech.create(
            model=config.model,
            voice=config.voice,
            input=text,
            response_format=(config.format.value if config.format else "mp3"),
            speed=config.speakingRate,
        )
        # Binary-response wrapper: `.aread()` on the async client. If the pinned
        # SDK version exposes only `.content`, use that — VERIFY against the
        # version actually pinned in pyproject.toml during apply.
        return await response.aread()
```

> `config.language` / `config.maxTokens` / `config.topP` are `None` when unset; the SDK treats `None` as "omit". Passing them unconditionally is intentional — it keeps the adapter free of per-field `if` ladders. `config.model` on **TTS** is the one field that is *never* `None` (required — §4a-B); `config.model` on **STT** still is, hence the surviving `whisper-1` fallback and the asymmetry logged in §4a-B.

### The HTTP-tool client

```python
class HttpxToolClient:
    def __init__(self, transport: httpx.AsyncBaseTransport | None = None) -> None:
        # `transport` is the test seam: httpx.MockTransport(handler) in tests,
        # None (real network) in production. Same DI shape as the adapters.
        self._transport = transport

    async def call(self, config, *, url, headers, body) -> tuple[int, str]:
        """`body` arrives ALREADY placeholder-resolved from the node executor
        (resolve_body, §4a-C) and is one of: None, dict, str. The method/body
        coherence check has already run, so no method-based gating here — the
        caller decided; this client transports.
        """
        sent = dict(headers)
        # Case-insensitive probe: HTTP header names are case-insensitive and an
        # author may legitimately write "content-type". Checking only the exact
        # "Content-Type" key would silently double-declare the header.
        author_set_content_type = any(k.lower() == "content-type" for k in sent)

        kwargs: dict[str, Any] = {}
        if isinstance(body, dict):
            # json= makes httpx serialize AND set application/json. Passing it
            # only when the author did NOT set a content type keeps the author
            # authoritative (§4a-C); otherwise serialize ourselves via content=.
            if author_set_content_type:
                kwargs["content"] = json.dumps(body).encode("utf-8")
            else:
                kwargs["json"] = body
        elif isinstance(body, str):
            kwargs["content"] = body.encode("utf-8")
            if not author_set_content_type:
                sent["Content-Type"] = "text/plain; charset=utf-8"
        # body is None -> no body kwarg at all, which is what GET needs.

        async with httpx.AsyncClient(
            transport=self._transport, timeout=(config.timeoutMs or 10_000) / 1000.0
        ) as client:
            response = await client.request(config.method.value, url, headers=sent, **kwargs)
        return response.status_code, response.text
```

A non-2xx is a **retryable** `HttpToolError`, not an exception that escapes — `specs/provider-adapters` requires "returns `ExecutionResult(status='error')`, not an exception".

> The `HttpToolClient` **Protocol signature is unchanged** — it already declared `body: object | None`, which `dict | str | None` satisfies. The three-way union is a *config* concern resolved before the boundary, so no adapter contract moves. That the Protocol survived a real schema addition untouched is a small piece of evidence that the node/adapter split is drawn in the right place.

## 6. Provider-Config Coercion (`config.py`) — the Python half of the `schemaVersion` seam

```python
def coerce_config(node: FlowNode, ctx: ExecutionContext, model: type[TModel]) -> TModel:
    """Parses FlowNode.config into its provider-contracts Pydantic model.

    The `schemaVersion` injection is NOT a convenience — it is required for
    correctness. All four provider schemas mark `schemaVersion` REQUIRED and
    set `additionalProperties: false` (verified against the JSON directly),
    while flow.ir.schema.json types FlowNode.config as a bare
    `{"type": "object"}`. So the repo's own canonical fixture —
    `{"provider": "openai", "model": "gpt-4.1"}` — would FAIL to parse.

    The enclosing FlowIr is the authoritative source of the wire version, so
    we inherit it — via ctx.schema_version, because the NodeExecutor Protocol
    hands executors only (node, state, ctx) and never the whole FlowIr.
    `**node.config` is spread LAST so an explicitly-supplied schemaVersion
    still wins (and a WRONG one is still rejected by the const).

    This logic is mirrored EXACTLY by node-config-validation.ts on the TS
    side — see design.md §7. If one side changes, both must.
    """
    candidate = {"schemaVersion": ctx.schema_version, **node.config}
    try:
        return model.model_validate(candidate)
    except ValidationError as exc:
        raise ConfigValidationError(
            f"node {node.id!r} has an invalid {model.__name__}: {exc.error_count()} error(s)",
            retryable=False,
        ) from exc
```

> The error message carries the **node id and the error count**, never the config values — a config could legitimately contain a `baseUrl` with credentials in it, and echoing a raw Pydantic error would print the offending value.

## 7. `additionalProperties` Semantics — the risk-#3 answer, stated plainly

**Read directly from the four schema files. All four are identical in the relevant respects:**

| Schema | `additionalProperties` | `required` |
|---|---|---|
| `llm-provider.schema.json` | **`false`** | `["schemaVersion", "provider", "model"]` — unchanged by §4a-A |
| `stt-provider.schema.json` | **`false`** | `["schemaVersion", "provider"]` — untouched |
| `tts-provider.schema.json` | **`false`** | `["schemaVersion", "provider", "voice"]` → **`[…, "provider", "model", "voice"]`** (§4a-B) |
| `http-tool-provider.schema.json` | **`false`** | `["schemaVersion", "method", "url"]` — unchanged by §4a-C |

(Confirmed independently by the generated Pydantic models: every one carries `model_config = ConfigDict(extra='forbid')` and a non-optional `schemaVersion: Literal['2026-01']`.)

**Yes — the new write-path validation would reject config shapes that are legal today, on two distinct axes:**

1. **Missing `schemaVersion`.** `flow.ir.schema.json` types `FlowNode.config` as a bare `{"type": "object"}`, so nothing today requires a node config to carry `schemaVersion`. The repo's own canonical fixture is `{"provider": "openai", "model": "gpt-4.1"}` — it appears in `packages/flow-schema/tests/test_validators.py` **and** `packages/flow-schema/test/validators.test.ts` — and it would be a **400** under a naive implementation. This is not a hypothetical; it is the shape every existing example uses.
2. **Any extra key.** `additionalProperties: false` means a node config carrying `label`, `notes`, or a leftover canvas field is a **400**. The canvas→IR compiler does not exist yet, so nothing is currently generating such keys — but this constrains what that compiler may ever emit. (`systemPrompt` **used to** be the headline casualty here; §4a-A makes it a real, accepted property, so it is no longer an example of this problem — it is the reason the three schema fields are in this change rather than deferred.)

3. **NEW, introduced by §4a-B: a `tts` node config without `model`.** This is the one axis where this change *deliberately* rejects a shape that was valid yesterday. It is audited fixture-by-fixture in §4a-B; the summary is that five test fixtures need a one-line addition and **no persisted row and no application source** is affected.

**What needs adjusting before shipping (decided):**

- **Inject the enclosing `FlowIr.schemaVersion` into the candidate config before validating**, on *both* sides of the boundary (`node-config-validation.ts` and `config.py`), spreading the node's own config last. This removes axis 1 entirely, with **no schema edit for this purpose** and no loss of strictness — a config that explicitly declares a *wrong* `schemaVersion` is still rejected by the `const`. (Note this stays true after §4a: the three new properties change *what* a valid config may contain, not *how* `schemaVersion` gets there.)
- **Keep `additionalProperties: false` as-is (axis 2 is accepted, deliberately).** Loosening it would destroy the entire value proposition of this validation: catching a typo'd config key at write time instead of at execution time. It genuinely narrows what is accepted, which is precisely what the proposal's rollback plan already anticipated ("the new check only ever *narrows* what's accepted"). **The right response to a missing capability is to add the property, not to open the schema** — which is exactly what §4a does for the three cases where the adapters proved a capability was missing.
- **Blast radius on existing tests, audited concretely: none break.** `apps/control-plane-api`'s fixtures (`test/integration/harness.ts#validFlowIr`, `bot-versions.service.spec.ts#VALID_FLOW_IR`) contain only `chat_input`/`chat_output` nodes with `config: {}` — both are **skipped** by the new validation. `examples/` contains no `llm`/`stt`/`tts`/`http_tool` node at all. `flow-schema`'s fixtures never pass through control-plane validation. **No stored row is ever re-validated** — the check is write-path only.

## 8. `node-config-validation.ts` (control-plane-api)

```ts
import {
  validateHttpToolProviderConfig,
  validateLlmProviderConfig,
  validateSttProviderConfig,
  validateTtsProviderConfig,
  type ValidationResult,
} from "@bot-genesis/provider-contracts";
import type { FlowIr } from "@bot-genesis/flow-schema";

type ProviderConfigValidator = (data: unknown) => ValidationResult<unknown>;

/**
 * A DATA map, not a switch — mirrors @bot-genesis/node-definitions' registry
 * shape, and makes "is this type known at all?" a single Object.hasOwn call.
 *
 * `null` means KNOWN-BUT-NO-CONTRACT (chat_input/chat_output have no
 * `configContract` in BASE_NODE_DEFINITIONS). `undefined` (absent key) means
 * UNKNOWN TYPE -> reject. These two cases MUST stay distinguishable, which is
 * why lookups use Object.hasOwn and never `map[type] !== undefined`.
 */
const NODE_CONFIG_VALIDATORS: Readonly<Record<string, ProviderConfigValidator | null>> = {
  chat_input: null,
  chat_output: null,
  llm: validateLlmProviderConfig,
  stt: validateSttProviderConfig,
  tts: validateTtsProviderConfig,
  http_tool: validateHttpToolProviderConfig,
};

export interface NodeConfigViolation {
  nodeId: string;
  nodeType: string;
  result: ValidationResult<unknown> | null; // null => unknown node type
}

/**
 * Returns the FIRST violation, or null if every node passes. First-only
 * (rather than collecting all) matches the existing create() flow, which
 * throws on the first failing gate.
 */
export function findNodeConfigViolation(flowIr: FlowIr): NodeConfigViolation | null {
  for (const node of flowIr.nodes) {
    if (!Object.hasOwn(NODE_CONFIG_VALIDATORS, node.type)) {
      return { nodeId: node.id, nodeType: node.type, result: null };
    }
    const validator = NODE_CONFIG_VALIDATORS[node.type];
    if (validator === null) {
      continue; // known type, no config contract — skip by design
    }
    // schemaVersion is INHERITED from the enclosing FlowIr; see design.md §7.
    // node.config is spread LAST so an explicit (and possibly wrong, and
    // therefore correctly rejected) schemaVersion still wins.
    const candidate = { schemaVersion: flowIr.schemaVersion, ...node.config };
    const result = validator(candidate);
    if (!result.valid) {
      return { nodeId: node.id, nodeType: node.type, result };
    }
  }
  return null;
}

export { NODE_CONFIG_VALIDATORS };
```

**Drift guard**: a unit test asserts `Object.keys(NODE_CONFIG_VALIDATORS).sort()` equals `BASE_NODE_DEFINITIONS.map(d => d.type).sort()`, and that every definition with a `configContract` maps to a non-null validator. `@bot-genesis/node-definitions` is added as a **devDependency only** — `configContract` is a human-readable string pointer, not a callable, so it cannot be dispatched on at runtime; the test is what keeps the two registries honest.

### `toValidationErrorBody` gains the offending node id

The existing helper's `field` parameter is widened from `"canvas" | "flowIr"` to `string` (both existing call sites keep working verbatim) and an optional `nodeId` is appended:

```ts
function toValidationErrorBody(field: string, result: ValidationResult<unknown>, nodeId?: string) {
  return {
    message: `Invalid ${field}`,
    field,
    ...(nodeId === undefined ? {} : { nodeId }),
    details: (result.errors ?? []).map((e) => ({
      instancePath: e.instancePath, schemaPath: e.schemaPath,
      keyword: e.keyword, message: e.message, params: e.params,
    })),
  };
}
```

Wired into `create()` immediately after the existing `validateFlowIr` gate and *before* the version cross-check — so nothing has touched the database:

```ts
const violation = findNodeConfigViolation(flowIr);
if (violation) {
  if (violation.result === null) {
    throw new BadRequestException({
      message: `Unknown node type "${violation.nodeType}"`,
      field: `flowIr.nodes[${violation.nodeId}].type`,
      nodeId: violation.nodeId,
      details: [],
    });
  }
  throw new BadRequestException(
    toValidationErrorBody(`flowIr.nodes[${violation.nodeId}].config`, violation.result, violation.nodeId),
  );
}
```

`field` reads `flowIr.nodes[n2].config` — the studio gets both a machine-readable `nodeId` and a human-readable path, satisfying the spec's *"names the offending `node.id`"*.

## 9. `run-request.schema.json` — the exact diff

```diff
   "type": "object",
   "additionalProperties": false,
   "required": ["schemaVersion", "flowId", "version", "input"],
   "properties": {
@@
     "variables": {
       "type": "object",
       "additionalProperties": { "type": "string" },
       "default": {},
       "description": "Non-secret runtime variables ..."
+    },
+    "flowIr": {
+      "type": "object",
+      "description": "Inline Flow IR to execute. OPTIONAL in the schema (additive + backward-compatible: an existing flowIr-less body still validates), but REQUIRED by the /run route, which rejects a body without it with 400. Typed as a generic object rather than a $ref to flow-schema's flow.ir.schema.json because cross-package/cross-file $refs are forbidden by the codegen constraint (scaffold-monorepo design.md, Architecture Decisions Changelog #2) — the runtime re-validates it with flow_schema.validate_flow_ir() on ingress, so the type is loose but the validation is not. apps/control-plane-api resolves the BotVersion in-process and embeds its flow_ir here, keeping runtime-api and standalone-runtime stateless (no DB, no service-to-service auth)."
     }
   }
 }
```

**Regenerated shapes (confirmed against how the existing generators treat `{"type": "object"}` — cf. `FlowNode.config`, which is already exactly this shape):**

```ts
// packages/shared-types/src/generated/types.ts
export interface RunRequest {
  // …unchanged…
  flowIr?: { [k: string]: unknown };
}
```

```python
# packages/shared-types/python/shared_types/generated/models.py
class RunRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    # …unchanged…
    flowIr: dict[str, Any] | None = Field(None, description='Inline Flow IR to execute. …')
```

`RunResult` is untouched. Round-trip assertion required by the proposal: `RunRequest.model_validate({...no flowIr...})` must succeed and yield `flowIr is None`.

> **TypeScript gotcha that WILL bite at apply time**: `FlowIr` is generated as an `interface`, and TypeScript grants *implicit index signatures* only to type aliases and object-literal types — **never to interfaces**. So `flowIr: botVersion.flowIr` is a **compile error** against `{ [k: string]: unknown }`. The fix is one localized, commented assertion at the single point the two representations meet (§11), not a change to either generated type. `as unknown as` is unnecessary — `as NonNullable<RunRequest["flowIr"]>` suffices, and it is sound in fact because `FlowIr`'s runtime shape is plain JSON.

## 10. `apps/runtime-api` — `/run` for real

```python
@router.post("/run", response_model=RunResult)  # 501 status_code REMOVED -> defaults to 200
def post_run(
    request: RunRequest,
    http_request: Request,
    run_service: RunService = Depends(get_run_service),  # noqa: B008
) -> RunResult:
    return run_service.run(request, dict(http_request.headers))
```

```python
class RunService:
    def run(self, request: RunRequest, headers: Mapping[str, str]) -> RunResult:
        session_id = request.sessionId or str(uuid.uuid4())

        # flowIr is OPTIONAL in the schema (additive/backward-compatible) but
        # REQUIRED here. 400, not a silent empty-flow placeholder — the old
        # stub's empty FlowIr(nodes=[], edges=[]) behaviour is deliberately gone.
        if request.flowIr is None:
            raise HTTPException(status_code=400, detail="flowIr is required")
        validation = validate_flow_ir(request.flowIr)
        if not validation.valid:
            raise HTTPException(status_code=400, detail={"message": "Invalid flowIr", "errors": validation.errors})
        flow_ir = FlowIr.model_validate(validation.data)

        # W3C trace context from the control-plane hop (ADR-0008). attach()
        # puts it in the ambient OTel context so flow.execute's root span
        # becomes a CHILD of the caller's span and shares its trace id.
        token = otel_context.attach(extract(headers))
        try:
            result = execute(
                flow_ir,
                input_text=request.input.text,
                variables=dict(request.variables or {}),
                session_id=session_id,
            )
        finally:
            otel_context.detach(token)

        return RunResult(
            schemaVersion=request.schemaVersion,
            sessionId=session_id,
            status=result.status,
            output=Output(text=(result.output or {}).get("text")) if result.output else None,
            error=result.error,
            traceId=result.trace_id,
        )
```

Decisions embedded above:

- **The route handler stays `def`, not `async def`.** Starlette runs a sync handler in a threadpool, so `execute()`'s internal `asyncio.run` has no running loop to collide with — the common path never touches `_run_blocking`'s thread fallback. (The fallback exists anyway so a future `async def` is not a landmine.)
- **A missing/invalid `flowIr` returns FastAPI's standard `{"detail": ...}` body, deliberately NOT a `RunResult`.** A `RunResult` asserts that an execution happened; none did. `specs/run-endpoint` requires only *"the API responds 400"*.
- **`status="error"` is HTTP `200`.** The wire contract already models the error in the body, and `501` is gone entirely.
- `main.py` calls `init_observability(service_name="runtime-api", service_version="0.1.0")` on startup (FastAPI `lifespan`), calls `handle.shutdown()` on teardown so spans flush, and its `description` no longer says "stub".

**Existing tests this breaks (must be rewritten, not deleted)**: `apps/runtime-api/tests/test_run.py`'s three cases all assert `501`. They become: `400` without `flowIr`, `200 + status="success"` with a fake-adapter flow, `200 + status="error"` on adapter failure, plus the preserved session-id echo.

## 11. Control-plane run proxy

### `dto/run-bot-version.dto.ts`

```ts
export class RunInputDto {
  @IsString()
  @MaxLength(32_000) // bounded so a request body cannot become a provider-cost DoS
  text!: string;
}

export class RunBotVersionDto {
  @ValidateNested()
  @Type(() => RunInputDto)
  input!: RunInputDto;

  @IsOptional()
  @IsString()
  @MinLength(1)
  sessionId?: string;

  // Record<string,string> is not expressible in class-validator. Rather than
  // hand-rolling a custom constraint, the assembled RunRequest is gate-validated
  // against run-request.schema.json with Ajv before it leaves this process —
  // the same "validate against the real schema" discipline create() already uses.
  @IsOptional()
  @IsObject()
  variables?: Record<string, string>;
}
```

The global `ValidationPipe` (`whitelist` + `forbidNonWhitelisted`) already 400s any extra key, so no audio field can be smuggled in.

### `trace-context.ts`

```ts
import { randomBytes } from "node:crypto";

// W3C Trace Context §3.2.2.3 — version 00, and neither trace-id nor
// parent-id may be all zeroes.
const TRACEPARENT = /^00-(?!0{32})[0-9a-f]{32}-(?!0{16})[0-9a-f]{16}-[0-9a-f]{2}$/;

/**
 * Forwards the caller's traceparent when present and well-formed, otherwise
 * synthesizes a fresh SAMPLED one so ADR-0008 correlation still survives the hop.
 *
 * This is HEADER-LEVEL propagation, deliberately: control-plane-api does not
 * wire the OTel SDK today (@bot-genesis/observability is not among its
 * dependencies), so there is no active span to derive a context from. When it
 * does adopt the SDK, replace this with the propagator API — the call site
 * does not change.
 */
export function resolveTraceparent(header: unknown): string {
  if (typeof header === "string" && TRACEPARENT.test(header)) return header;
  return `00-${randomBytes(16).toString("hex")}-${randomBytes(8).toString("hex")}-01`;
}
```

The trailing `01` (sampled) on the synthesized value is load-bearing: with `00`, a downstream sampler may drop the runtime's spans and `RunResult.traceId` would point at nothing.

### `runtime-client.service.ts`

```ts
@Injectable()
export class RuntimeClientService {
  private readonly logger = new Logger(RuntimeClientService.name);
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(configService: ConfigService) {
    // getOrThrow: a control plane that cannot reach the runtime is
    // misconfigured; fail at boot, not on the first /run.
    this.baseUrl = configService.getOrThrow<string>("RUNTIME_API_URL").replace(/\/+$/, "");
    // ConfigService does NOT coerce env vars — get<number>() on a real
    // environment returns a STRING. Parse explicitly (same class of bug the
    // DATABASE_POOL_MAX read has to avoid).
    const raw = Number.parseInt(configService.get<string>("RUNTIME_RUN_TIMEOUT_MS") ?? "", 10);
    this.timeoutMs = Number.isFinite(raw) && raw > 0 ? raw : 60_000;
  }

  async run(runRequest: RunRequest, traceparent: string): Promise<RunResult> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/run`, {
        method: "POST",
        headers: { "content-type": "application/json", traceparent },
        body: JSON.stringify(runRequest),
        // Node 22 global. Aborts land in the catch below as TimeoutError.
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      // Connection refused, DNS failure and client-side timeout all arrive
      // here. None is the CALLER's fault and none is OUR bug -> 502, never a
      // raw 500. (504 was considered and rejected: specs/control-plane-crud
      // explicitly requires 502 for "connection refused or timeout".)
      this.logger.error(`runtime-api call failed: ${(error as Error).name}`);
      throw new BadGatewayException("runtime-api is unavailable");
    }

    if (!response.ok) {
      this.logger.error(`runtime-api returned ${response.status}`);
      throw new BadGatewayException(`runtime-api returned ${response.status}`);
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new BadGatewayException("runtime-api returned a non-JSON body");
    }

    // Same fail-closed discipline as the write path: trust nothing that
    // crosses a boundary, validate against the shared schema.
    const validated = validateRunResult(body);
    if (!validated.valid) {
      throw new BadGatewayException("runtime-api returned a malformed RunResult");
    }
    return validated.data as RunResult;
  }
}
```

`BadGatewayException` extends `HttpException`, so Nest's built-in exception filter renders the `502` — **no new filter, no `APP_FILTER` registration**. Provided by `BotVersionsModule` (which must import `ConfigModule`); no new npm dependency.

### `bot-versions.service.ts#run()`

```ts
async run(
  organizationId: string, botId: string, version: string,
  dto: RunBotVersionDto, traceparent: string,
): Promise<RunResult> {
  // Reuses the existing org-scoped lookup verbatim: a version in another
  // organization 404s here, before any network call is made.
  const botVersion = await this.findOne(organizationId, botId, version);

  const runRequest: RunRequest = {
    schemaVersion: SCHEMA_VERSION,
    flowId: botVersion.flowIr.flowId,       // per the proposal: derived from the IR
    version: botVersion.version,            // == flowIr.version, enforced at create()
    input: { text: dto.input.text },
    variables: dto.variables ?? {},
    // See design.md §9: FlowIr is an INTERFACE, and TS grants implicit index
    // signatures only to type aliases / object literals — so this assignment
    // needs one localized assertion. Sound in fact: FlowIr's runtime shape is
    // plain JSON, and runtime-api re-validates it with validate_flow_ir().
    flowIr: botVersion.flowIr as NonNullable<RunRequest["flowIr"]>,
    // Ajv sees a present-but-undefined property as PRESENT and fails its
    // minLength check. Spread conditionally — do NOT write `sessionId: dto.sessionId`.
    ...(dto.sessionId ? { sessionId: dto.sessionId } : {}),
  };

  const validation = validateRunRequest(runRequest);
  if (!validation.valid) {
    throw new BadRequestException(toValidationErrorBody("runRequest", validation));
  }
  return this.runtimeClient.run(runRequest, traceparent);
}
```

### `bot-versions.controller.ts`

```ts
@Post(":version/run")
// @Post defaults to 201; a run is not a creation. Also: this route neither
// writes nor mutates any BotVersion row — immutability is preserved.
@HttpCode(HttpStatus.OK)
run(
  @CurrentUser() user: AuthenticatedUser,
  @Param() params: BotVersionParamsDto,   // reuses GET :version's addressing
  @Body() dto: RunBotVersionDto,
  @Req() request: Request,
): Promise<RunResult> {
  return this.botVersionsService.run(
    user.organizationId, params.botId, params.version, dto,
    resolveTraceparent(request.headers.traceparent),
  );
}
```

Authentication is inherited from the global `JwtAuthGuard` (no `@Public()`), so a missing token is a `401` with zero extra code — the spec scenario is satisfied by the existing fail-closed default.

## 12. Observability Wiring (`tracing.py`)

```python
_logger = logging.getLogger("flow_executor")
_tracer = get_tracer("flow_executor", "0.1.0")


@contextmanager
def flow_span(flow_ir: FlowIr, ctx: ExecutionContext) -> Iterator[Span]:
    with _tracer.start_as_current_span(
        "flow.execute",
        attributes={
            "flow.flow_id": flow_ir.flowId,
            "flow.version": flow_ir.version,
            "flow.session_id": ctx.session_id,
            "flow.node_count": len(flow_ir.nodes),
        },
    ) as span:
        yield span


@contextmanager
def node_span(node: FlowNode, ctx: ExecutionContext) -> Iterator[Span]:
    # Child-of-root parenting works because start_as_current_span uses
    # contextvars, and asyncio COPIES the context at task creation — LangGraph
    # spawns node tasks while the root span is current, so each node span
    # parents correctly even across parallel branches.
    with _tracer.start_as_current_span(
        "flow.node",
        attributes={
            "flow.flow_id": ctx.flow_id, "flow.version": ctx.version,
            "flow.session_id": ctx.session_id,
            "flow.node_id": node.id, "flow.node_type": node.type,
        },
    ) as span:
        yield span


def log_event(event: str, *, ctx: ExecutionContext, **fields: object) -> None:
    """One JSON object per line on stdout. NEVER carries a resolved secret,
    a provider config value, or audio bytes — only ids, types, durations,
    counts and error strings (whose only secret-adjacent content is an env
    var NAME, which is public by construction).
    """
    _logger.info(json.dumps({
        "event": event, "flow_id": ctx.flow_id, "version": ctx.version,
        "session_id": ctx.session_id, **fields,
    }, default=str))
```

`ExecutionResult.trace_id` is `format(root_span.get_span_context().trace_id, "032x")` — the 32-hex-char W3C form, so `RunResult.traceId` is directly comparable to the `traceparent` the control plane sent.

## 13. Testing Strategy

| Layer | What | How |
|---|---|---|
| Unit (Py) | Compiler: node/edge counts, entry/terminal wiring, duplicate ids, unknown edge target, reserved-name collision, empty flow, cycle | `compile_flow()` directly + `CompilationError` assertions |
| Unit (Py) | Each of the 6 node executors | Fake adapters; `stt`/`tts` driven via `execute(..., input_audio=b"...")` — no HTTP, no audio wire field |
| Unit (Py) | Policy semantics | Call-counting fakes (below) |
| Unit (Py) | Adapters | `httpx.MockTransport` for `http_tool`; the three openai adapters covered by Protocol-conformance + arg-shaping assertions against a stubbed client |
| Unit (Py) | Tracing | `init_observability(trace_exporter=InMemorySpanExporter())` + `handle.force_flush()` |
| Contract (TS+Py) | **provider-contracts regression after the §4a schema edits** | `packages/provider-contracts`' existing Vitest + pytest suites, re-run after `codegen`. TTS fixtures updated (§4a-B table); **+3 new cases**: `systemPrompt` accepted / omitted-still-valid on LLM, `model`-less TTS rejected, `body` accepted in all three forms (`dict` / `str` / `null`) on http-tool. |
| Unit (TS) | `findNodeConfigViolation` + the `BASE_NODE_DEFINITIONS` drift guard | Jest, pure function, no DI |
| Unit (Py) | `resolve_body` placeholder walk | Nested dict/list, unresolved-placeholder raises non-retryably, keys untouched, non-string leaves pass through |
| Unit (Py) | http_tool content-type dispatch | `httpx.MockTransport` asserting: dict → `application/json`; str → `text/plain; charset=utf-8`; author-set `content-type` (lowercase) is **not** overridden; GET + non-null body → non-retryable `ConfigValidationError` |
| Unit (Py) | `llm` system-message assembly | `FakeLlmAdapter.calls[0]` == `[system, user]` with `systemPrompt` set, `[user]` without — the fake already records the full message list |
| Unit (TS) | `RuntimeClientService` 502 translation | `global.fetch` stubbed to reject / return 500 / return malformed JSON |
| Integration (TS) | `POST :version/run` 401 / 404-cross-org / 502 / 200 | `*.int-spec.ts` against real Postgres, `fetch` stubbed |
| Cross-app (Py) | ADR-0002 identical execution | Below |
| Regression (Py) | `test_regression_single_executor.py` | **Unmodified** — must stay green |

### Fake adapters (the DI seam, mirroring `ObservabilityHandle(trace_exporter=...)`)

```python
class FakeLlmAdapter:
    """Counts its own invocations. That counter IS the maxRetries assertion."""

    def __init__(self, *, response: str = "ok", fail_with: Exception | None = None, delay_s: float = 0.0):
        self.calls: list[list[ChatMessage]] = []
        self._response, self._fail_with, self._delay_s = response, fail_with, delay_s

    async def complete(self, messages: list[ChatMessage], config: LlmProviderConfig) -> str:
        self.calls.append(list(messages))
        if self._delay_s:
            # await, not time.sleep: only an awaited sleep is CANCELLABLE by
            # asyncio.wait_for. A blocking sleep would make the timeout test a lie.
            await asyncio.sleep(self._delay_s)
        if self._fail_with:
            raise self._fail_with
        return self._response
```

**The `maxRetries` assertion, concretely** — no mocking framework, no call-order magic, just the fake's own list:

```python
def test_max_retries_produces_exactly_n_plus_one_invocations() -> None:
    fake = FakeLlmAdapter(fail_with=RuntimeError("provider exploded"))
    flow_ir = llm_flow(policies=Policies(timeoutMs=5_000, maxRetries=2))

    result = execute(
        flow_ir, input_text="hola",
        adapters=AdapterRegistry(llm={"openai": fake}),
    )

    assert result.status == "error"
    assert len(fake.calls) == 3          # 1 initial + 2 retries — the spec's requirement
    assert result.trace_id is not None
    assert [t["attempts"] for t in result.node_traces if t["node_type"] == "llm"] == [3]
```

**The timeout assertion** pins the *per-attempt* semantics decided in §2:

```python
def test_timeout_trips_and_does_not_wait_for_the_slow_adapter() -> None:
    fake = FakeLlmAdapter(delay_s=5.0)
    started = time.perf_counter()
    result = execute(
        llm_flow(policies=Policies(timeoutMs=50, maxRetries=0)),
        input_text="hola", adapters=AdapterRegistry(llm={"openai": fake}),
    )
    assert result.status == "error"
    assert len(fake.calls) == 1                       # maxRetries=0 -> exactly 1 attempt
    assert time.perf_counter() - started < 1.0        # cancelled at ~50ms, not 5s
```

### The ADR-0002 identical-execution test — with zero `standalone-runtime` diffs

`run_standalone(flow_ir)` is annotated `-> None` and **discards** the result, so it cannot itself be diffed against `/run`. Changing that would be a source diff to `apps/standalone-runtime`, which a success criterion forbids. The test therefore exercises the executor **through standalone-runtime's own import path** — which is exactly what the guarantee is about (both apps resolve the *same* function object) — while keeping the existing `is`-identity guard:

```python
# apps/runtime-api/tests/test_identical_execution.py
from standalone_runtime.entrypoint import execute as standalone_execute

def test_standalone_and_run_endpoint_produce_the_same_result() -> None:
    flow_ir_dict, fake = chat_llm_flow_dict(), FakeLlmAdapter(response="hola desde el bot")

    # 1. Via standalone-runtime's import of flow_executor.execute.
    standalone = standalone_execute(
        FlowIr.model_validate(flow_ir_dict), input_text="hola",
        adapters=AdapterRegistry(llm={"openai": fake}),
    )

    # 2. Via runtime-api's HTTP surface, same flow, same fake.
    with override_adapters(AdapterRegistry(llm={"openai": FakeLlmAdapter(response="hola desde el bot")})):
        response = client.post("/run", json={
            "schemaVersion": "2026-01", "flowId": flow_ir_dict["flowId"],
            "version": flow_ir_dict["version"], "input": {"text": "hola"},
            "flowIr": flow_ir_dict,
        })

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == standalone.status == "success"
    assert body["output"]["text"] == standalone.output["text"]
    # trace_id/session_id are per-execution and deliberately NOT compared.

def test_run_standalone_still_accepts_a_bare_flow_ir() -> None:
    # Proves the positional signature is intact — the reason standalone-runtime
    # needs zero diffs. Also replaces the old NotImplementedError assertion in
    # apps/standalone-runtime/tests/test_entrypoint.py.
    run_standalone(FlowIr.model_validate(chat_llm_flow_dict()))
```

`override_adapters` is a FastAPI `dependency_overrides` seam on `get_run_service` — the same DI seam the current stub already exposes, used for its intended purpose rather than invented here.

**Secret-hygiene assertion** (`specs/provider-adapters`): a test sets a sentinel env var, runs a flow, and asserts the sentinel value appears in **no** exported span attribute and **no** captured log record — with the env var *name* asserted present in the missing-secret error path, proving names are surfaced and values are not.

### Manual Smoke Test Runbook — real `OPENAI_API_KEY` (NOT run in CI)

Per proposal.md's Success Criteria: *"...and with a **real `OPENAI_API_KEY`** in a documented manual smoke test"* (tasks.md 10.5/11.1). This is deliberately **not** automated — CI has zero provider credentials configured (§10.4's own repo-wide sweep confirms this, and it is the whole reason fake adapters exist as a first-class test seam). Run this by hand whenever a change to the `openai` LLM adapter path needs a real-API confidence check before merging.

**Prerequisites**: a real, funded OpenAI API key with access to a chat-completions model (e.g. `gpt-4o-mini`). Never commit it; never put it in `.env.example`, `docker-compose.yml`, or any test fixture — those carry the dev-only placeholder `sk-dev-placeholder-not-a-real-key` on purpose.

1. **Boot `apps/runtime-api` for real**, with the real key exported only into this one shell's environment (never written to a file in the repo):
   ```bash
   export OPENAI_API_KEY="sk-...your-real-key..."
   uv run uvicorn app.main:app --app-dir apps/runtime-api --host 127.0.0.1 --port 8811
   ```
2. **Confirm it is up**: `curl -s http://127.0.0.1:8811/health` → `200`.
3. **POST a real `chat_input → llm → chat_output` flow** through `/run`, with `config.provider: "openai"` and a real, cheap `model` (no `systemPrompt` required, but including one exercises §4a-A's real schema field too):
   ```bash
   curl -s -X POST http://127.0.0.1:8811/run \
     -H 'content-type: application/json' \
     -d '{
       "schemaVersion": "2026-01",
       "flowId": "manual-smoke-real-openai",
       "version": "0.1.0",
       "input": {"text": "Decime en una sola frase por qué OpenTelemetry usa trace-ids de 128 bits."},
       "flowIr": {
         "schemaVersion": "2026-01",
         "flowId": "manual-smoke-real-openai",
         "version": "0.1.0",
         "nodes": [
           {"id": "in", "type": "chat_input", "config": {}},
           {"id": "llm", "type": "llm", "config": {
             "provider": "openai", "model": "gpt-4o-mini",
             "systemPrompt": "Respondé siempre en una sola oración, en español rioplatense."
           }},
           {"id": "out", "type": "chat_output", "config": {}}
         ],
         "edges": [
           {"from": {"node": "in", "port": "text"}, "to": {"node": "llm", "port": "text"}},
           {"from": {"node": "llm", "port": "text"}, "to": {"node": "out", "port": "text"}}
         ]
       }
     }'
   ```
4. **Confirm manually** (this step is inherently non-deterministic — an LLM's exact wording cannot be asserted in an automated test):
   - HTTP status is `200`.
   - `status: "success"`.
   - `output.text` is a real, non-empty, on-topic sentence — not the fake adapter's canned string, not an error.
   - `traceId` is a populated 32-hex-char string.
5. **Negative check** (proves the key is genuinely being used, not silently bypassed): unset `OPENAI_API_KEY`, restart the process, repeat step 3 — expect `200` with `status: "error"` and an error message naming the *missing env var* (`resolve_secret`'s `MissingSecretError`), never a raw `401` from OpenAI leaking through and never a `500`.
6. **Tear down**: kill the `uvicorn` process; confirm `OPENAI_API_KEY` is unset again in the shell (`unset OPENAI_API_KEY`) before doing anything else in that terminal.

This runbook step is intentionally the *only* place in this change that ever talks to the real OpenAI API — every automated test (unit, integration, and the cross-cutting Phase 10 suite) uses `FakeLlmAdapter`/`FakeSttAdapter`/`FakeTtsAdapter` or a stubbed `httpx` transport, per `specs/provider-adapters`' "Fake Adapter Test Seam" requirement.

## Rollout / Migration

**No data migration — no new table, no backfill, no stored row is ever re-read or re-validated.** That much is unchanged.

**But "no schema change" is no longer accurate**, and the sentence is corrected rather than quietly left standing: §4a edits three JSON Schema contracts in `packages/provider-contracts`. These are *contract* changes, not *database* changes — the distinction is what keeps the rollout trivial:

| Addition | Compatibility | Revert cost |
|---|---|---|
| `LlmProviderConfig.systemPrompt` | **Purely additive.** Optional, no `default`. Every config valid before is valid after, and parses to the same values. | Delete the property + regenerate. Any config using it becomes a 400 — i.e. reverting is itself the breaking direction, which is the normal shape of an additive field. |
| `HttpToolProviderConfig.body` | **Purely additive.** Optional, no `default`. Same argument. | Same. |
| `TtsProviderConfig.model` | **Breaking-if-used.** A new `BotVersion` whose `tts` config omits `model` is now a **400** where it was previously accepted. | Revert = re-loosening, which breaks nothing. |

The `model` break is shippable **now** and would not be later, and that is the timing argument: this repo has **zero persisted `tts` node configs** (audited in §4a-B — no example flow, no fixture, no seed). The cost of requiring `model` is five test fixtures today; after the studio (Épica 4) starts producing real voice bots it is a data migration. Do it while it is free.

The three revert axes described in the proposal stay independent; the schema edits attach to the `flow-executor` axis (the adapters cannot function without them) and revert with it.

## Open Questions / Follow-ups

- [x] ~~`LlmProviderConfig` has no prompt/system-message field~~ — **RESOLVED in this change** as a real optional `systemPrompt` property (§4a-A), on the user's explicit direction, rather than deferred.
- [x] ~~`TtsProviderConfig` has no `model`; `HttpToolProviderConfig` has no request body~~ — **RESOLVED in this change** as real schema fields (§4a-B: `model`, REQUIRED, breaking-if-used; §4a-C: `body`, optional, `object|string|null`). The adapter-level `DEFAULT_TTS_MODEL` constant and the hardcoded `{"text": …, "variables": …}` envelope are deleted.
- [ ] **`SttProviderConfig.model` remains OPTIONAL with a `whisper-1` adapter fallback**, while `LlmProviderConfig.model` and now `TtsProviderConfig.model` are REQUIRED. This asymmetry is *knowingly accepted*, not overlooked (reasoning in §4a-B). Making it required is a 2-fixture change today (`tests/test_validators.py::TestSttProviderConfig::test_accepts_minimal_config` and the TS `accepts a minimal valid STT config`) and grows with adoption — worth doing soon, for the same "do it while it is free" reason that justified the TTS break.
- [ ] **`{{variable}}` substitution is scoped to `http_tool` only** (`url`/`headers`/`body`). Extending it to `LlmProviderConfig.systemPrompt` is the obvious next ask, and is deliberately NOT done here: `variables` originate with the **API caller**, so splicing them into a system instruction is a prompt-injection surface that needs a real decision (allowlist? escape? a separate author-declared `templateVariables` set?), not a drive-by extension (§4a-A).
- [ ] **A JSON *array* is not a valid `HttpToolProviderConfig.body`** (§4a-C) — the string form plus an explicit `Content-Type` is the documented escape hatch. Add `"array"` to the type union if a real flow needs it.
- [ ] **`flow.ir.schema.json` does not enforce `FlowNode.id` uniqueness.** The compiler rejects duplicates at runtime; a `uniqueItems`-style constraint would be better caught at write time.
- [ ] Fan-out DAGs resolve `current_text` by last-write-wins, which is non-deterministic (§1). Revisit when the IR schema models joins.
- [ ] Bundle-size impact of `langgraph` + `openai` on the exported `standalone-runtime` — measure in verify, per the proposal's accepted risk.
- [ ] `control-plane-api` propagates `traceparent` at the header level only; adopt the OTel SDK there so the propagator API can replace `trace-context.ts`.
- [ ] Whether `run_standalone()` should return `ExecutionResult` — a 2-line diff, deliberately deferred to Épica 6's bundle-loader/CLI work to keep this change's zero-diff criterion honest.

## ADR-Worthy Decisions (for the deferred `formalize-initial-adrs` change)

1. **LangGraph as the execution substrate** — a documented reversal, expensive to undo, and the bundle-weight tradeoff was accepted deliberately.
2. **`Policies` enforced by our own wrapper rather than LangGraph's `RetryPolicy`/step timeout** — "we adopted the framework and then did not use its retry feature" demands a recorded rationale.
3. **Adapter Protocol + registry keyed by `config.provider`, with secrets resolved from env-var *names*** — makes ADR-0009 executable and defines the extension path for every future provider.
4. **`schemaVersion` inherited from the enclosing `FlowIr` at the node-config validation seam, on both language sides** — a cross-boundary convention that silently breaks validation if only one side implements it.
5. **Inline `flowIr` on `RunRequest` with control-plane proxying** — the concrete form of ADR-0002's stateless-runtime guarantee (no DB, no service-to-service auth in the runtime).
6. **A capability the adapter needs must be expressible in the provider config, or it does not exist — and `TtsProviderConfig.model` is REQUIRED with no default** (§4a). Two things a future reader will challenge: (a) the proposal said the provider schemas were `Unchanged` and they are not, and (b) a required field with no default is a deliberate breaking change accepted *because* the repo has zero persisted `tts` configs today. Both the "`additionalProperties: false` turns a convention into a wall" argument and the "do the break while it is free" timing argument need to be on the record, or the next person will read this as an accident.
