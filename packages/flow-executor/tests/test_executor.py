"""tests/test_executor.py — the REAL `execute()`/`aexecute()` (design.md
§3). Replaces the stub-era assertions (task 6.3): a real success case plus
one error-as-value test per failure mode named in the proposal's Success
Criteria — adapter failure, HTTP-tool failure, unknown node type, unknown
provider, timeout — each asserting a populated `trace_id`
(specs/flow-execution "Error-as-Value Result Mapping").
"""

from __future__ import annotations

import inspect
import time

import flow_executor
import pytest
from fakes import FakeLlmAdapter, make_mock_transport
from flow_executor import AdapterRegistry, ExecutionResult, execute
from flow_executor.adapters.http_client import HttpxToolClient
from flow_schema import FlowIr, Policies


def _node(node_id: str, node_type: str, **kwargs: object) -> dict:
    return {"id": node_id, "type": node_type, "config": {}, **kwargs}


def _edge(source: str, target: str, port: str = "text") -> dict:
    return {"from": {"node": source, "port": port}, "to": {"node": target, "port": port}}


def _chat_only_flow_ir() -> FlowIr:
    """The minimal `chat_input -> chat_output` flow — no LLM needed,
    proving the OLD stub behavior (unconditional `NotImplementedError`) is
    genuinely gone: this flow executes successfully end-to-end through the
    real compiled graph.
    """
    return FlowIr(
        schemaVersion="2026-01",
        flowId="regression-guard-flow",
        version="0.1.0",
        nodes=[
            _node("n1", "chat_input", outputs=["text"]),
            _node("n2", "chat_output", inputs=["text"]),
        ],
        edges=[_edge("n1", "n2")],
    )


def _llm_flow_ir(*, policies: Policies | None = None) -> FlowIr:
    return FlowIr(
        schemaVersion="2026-01",
        flowId="llm-flow",
        version="0.1.0",
        nodes=[
            _node("n1", "chat_input", outputs=["text"]),
            _node(
                "n2",
                "llm",
                config={"provider": "openai", "model": "gpt-4.1"},
                inputs=["text"],
                outputs=["response"],
            ),
            _node("n3", "chat_output", inputs=["response"]),
        ],
        edges=[_edge("n1", "n2"), _edge("n2", "n3", port="response")],
        policies=policies,
    )


def _http_tool_flow_ir() -> FlowIr:
    return FlowIr(
        schemaVersion="2026-01",
        flowId="http-tool-flow",
        version="0.1.0",
        nodes=[
            _node("n1", "chat_input", outputs=["text"]),
            _node(
                "n2",
                "http_tool",
                config={"method": "POST", "url": "https://api.example.com/x"},
                inputs=["text"],
                outputs=["response"],
            ),
            _node("n3", "chat_output", inputs=["response"]),
        ],
        edges=[_edge("n1", "n2"), _edge("n2", "n3", port="response")],
    )


class TestRegressionGuardRealExecutionReplacesTheStub:
    def test_minimal_flow_with_no_llm_executes_successfully_end_to_end(self) -> None:
        # THE regression guard for task 6.4's neighbor concern: the old stub
        # raised NotImplementedError unconditionally for ANY FlowIr,
        # including this one. It must now genuinely succeed.
        result = execute(_chat_only_flow_ir(), input_text="hola mundo")
        assert isinstance(result, ExecutionResult)
        assert result.status == "success"
        assert result.output == {"text": "hola mundo"}
        assert result.trace_id is not None
        assert len(result.node_traces) == 2


class TestSuccessCase:
    def test_chat_input_llm_chat_output_returns_fake_adapter_response(self) -> None:
        fake = FakeLlmAdapter(response="hola desde el bot")
        result = execute(
            _llm_flow_ir(),
            input_text="hola",
            adapters=AdapterRegistry(llm={"openai": fake}),
        )
        assert result.status == "success"
        assert result.output == {"text": "hola desde el bot"}
        assert result.trace_id is not None
        assert len(fake.calls) == 1


class TestErrorAsValueNeverRaises:
    """One test per failure mode named in proposal.md's Success Criteria —
    every one returns ExecutionResult(status="error", ...) with a
    populated trace_id, and NONE lets an exception escape `execute()`.
    """

    def test_adapter_failure_is_caught(self) -> None:
        fake = FakeLlmAdapter(fail_with=RuntimeError("provider exploded"))
        result = execute(
            _llm_flow_ir(policies=Policies(timeoutMs=5_000, maxRetries=0)),
            input_text="hola",
            adapters=AdapterRegistry(llm={"openai": fake}),
        )
        assert result.status == "error"
        assert result.trace_id is not None
        assert result.error is not None

    def test_http_tool_failure_is_caught(self) -> None:
        def handler(request):
            import httpx

            return httpx.Response(500, text="boom")

        client = HttpxToolClient(transport=make_mock_transport(handler))
        result = execute(
            _http_tool_flow_ir(),
            input_text="hola",
            adapters=AdapterRegistry(http=client),
        )
        assert result.status == "error"
        assert result.trace_id is not None

    def test_unknown_node_type_is_caught(self) -> None:
        flow_ir = FlowIr(
            schemaVersion="2026-01",
            flowId="unknown-type-flow",
            version="0.1.0",
            nodes=[
                _node("n1", "chat_input", outputs=["text"]),
                _node("n2", "some_totally_unknown_kind", inputs=["text"]),
            ],
            edges=[_edge("n1", "n2")],
        )
        result = execute(flow_ir, input_text="hola")
        assert result.status == "error"
        assert result.trace_id is not None
        assert "some_totally_unknown_kind" in (result.error or "")

    def test_unknown_provider_is_caught(self) -> None:
        flow_ir = _llm_flow_ir()
        flow_ir.nodes[1].config = {"provider": "does-not-exist", "model": "x"}
        result = execute(
            flow_ir, input_text="hola", adapters=AdapterRegistry(llm={"openai": FakeLlmAdapter()})
        )
        assert result.status == "error"
        assert result.trace_id is not None

    def test_timeout_is_caught_and_does_not_hang(self) -> None:
        fake = FakeLlmAdapter(delay_s=5.0)
        started = time.perf_counter()
        result = execute(
            _llm_flow_ir(policies=Policies(timeoutMs=50, maxRetries=0)),
            input_text="hola",
            adapters=AdapterRegistry(llm={"openai": fake}),
        )
        elapsed = time.perf_counter() - started
        assert result.status == "error"
        assert result.trace_id is not None
        assert elapsed < 1.0  # cancelled at ~50ms, not the fake's 5s delay

    def test_compilation_error_still_yields_a_populated_trace_id(self) -> None:
        # An empty flow (no executable nodes) fails at compile_flow(), BEFORE
        # any node dispatch — the root span is opened before compilation
        # specifically so this path still returns a real trace_id.
        empty_flow_ir = FlowIr(
            schemaVersion="2026-01", flowId="empty-flow", version="0.1.0", nodes=[], edges=[]
        )
        result = execute(empty_flow_ir)
        assert result.status == "error"
        assert result.trace_id is not None


class TestPublicApiSurface:
    def test_module_exports_the_real_engine_surface(self) -> None:
        assert set(flow_executor.__all__) == {
            "AdapterRegistry",
            "DEFAULT_TTL_SECONDS",
            "END_SESSION_KEY",
            "ExecutionResult",
            "HttpToolClient",
            "LlmAdapter",
            "SessionStore",
            "SqliteSessionStore",
            "SttAdapter",
            "TtsAdapter",
            "aexecute",
            "execute",
            "merge_session_variables",
            "resolve_ttl_seconds",
            "should_end_session",
        }
        assert flow_executor.execute is execute
        assert flow_executor.ExecutionResult is ExecutionResult

    def test_execute_still_accepts_flow_ir_positionally(self) -> None:
        # THE load-bearing property (design.md): execute(flow_ir) must
        # still work positionally so apps/standalone-runtime needs zero
        # source diffs. New capabilities arrive via **kwargs, forwarded to
        # aexecute()'s explicit keyword-only parameters.
        signature = inspect.signature(execute)
        params = list(signature.parameters.values())
        assert params[0].name == "flow_ir"
        assert params[0].kind == inspect.Parameter.POSITIONAL_OR_KEYWORD

    def test_execution_result_has_documented_fields_with_defaults(self) -> None:
        result = ExecutionResult(status="success")
        assert result.status == "success"
        assert result.output is None
        assert result.error is None
        assert result.trace_id is None
        assert result.node_traces == []

    def test_execution_result_error_shape(self) -> None:
        result = ExecutionResult(
            status="error",
            error="boom",
            trace_id="trace-123",
            node_traces=[{"node_id": "n1", "duration_ms": 5}],
        )
        assert result.status == "error"
        assert result.error == "boom"
        assert result.trace_id == "trace-123"
        assert result.node_traces == [{"node_id": "n1", "duration_ms": 5}]

    def test_execute_does_not_swallow_a_non_flow_ir_argument(self) -> None:
        # Passing something that is not a FlowIr at all should fail with an
        # AttributeError (accessing .policies on a non-FlowIr) — proves
        # aexecute() genuinely inspects its argument rather than silently
        # succeeding on garbage input BEFORE the error-as-value contract
        # (which only applies to node/adapter/timeout/compilation failures
        # of a real FlowIr) kicks in.
        with pytest.raises(AttributeError):
            execute(object())  # type: ignore[arg-type]
