"""tests/test_nodes_http_tool.py — the `http_tool` node executor
(design.md §4a-C, §5). Covers `resolve_body`'s recursive placeholder walk,
the method/body coherence check (GET + body -> non-retryable), the
`authEnvVar` -> `Authorization` header, and dispatch through a
`httpx.MockTransport`-backed `HttpxToolClient`.
"""

from __future__ import annotations

import pytest
from fakes import make_mock_transport
from flow_executor.adapters import AdapterRegistry
from flow_executor.adapters.http_client import HttpxToolClient
from flow_executor.compiler import ExecutionContext
from flow_executor.errors import ConfigValidationError, HttpToolError, UnresolvedVariableError
from flow_executor.nodes.http_tool import execute_http_tool, resolve_body, resolve_placeholders
from flow_schema import FlowNode


def _ctx(*, adapters: AdapterRegistry) -> ExecutionContext:
    return ExecutionContext(
        flow_id="f1",
        version="0.1.0",
        schema_version="2026-01",
        session_id="sess-1",
        adapters=adapters,
        timeout_s=30.0,
        max_retries=1,
    )


def _state(*, variables: dict[str, str] | None = None, current_text: str = "hola") -> dict:
    return {
        "input_text": "hola",
        "input_audio": None,
        "variables": variables or {},
        "session_id": "sess-1",
        "current_text": current_text,
        "audio": None,
        "node_traces": {},
        "failures": [],
    }


class TestResolvePlaceholders:
    def test_substitutes_a_known_variable(self) -> None:
        assert resolve_placeholders("hi {{name}}", {"name": "world"}, where="test") == "hi world"

    def test_unresolved_placeholder_raises_non_retryably(self) -> None:
        with pytest.raises(UnresolvedVariableError) as exc_info:
            resolve_placeholders("hi {{missing}}", {}, where="test")
        assert exc_info.value.retryable is False


class TestResolveBody:
    def test_none_body_stays_none(self) -> None:
        assert resolve_body(None, {}) is None

    def test_string_body_is_substituted(self) -> None:
        assert resolve_body("hello {{name}}", {"name": "bot"}) == "hello bot"

    def test_nested_dict_and_list_substituted_keys_untouched(self) -> None:
        body = {"message": "{{text}}", "items": [{"sku": "{{sku}}"}, "literal"]}
        scope = {"text": "hola", "sku": "ABC-1"}
        assert resolve_body(body, scope) == {
            "message": "hola",
            "items": [{"sku": "ABC-1"}, "literal"],
        }

    def test_non_string_leaves_pass_through_untouched(self) -> None:
        body = {"count": 5, "active": True, "nothing": None}
        assert resolve_body(body, {}) == body

    def test_unresolved_placeholder_deep_inside_body_raises_non_retryably(self) -> None:
        with pytest.raises(UnresolvedVariableError) as exc_info:
            resolve_body({"items": [{"sku": "{{missing}}"}]}, {})
        assert exc_info.value.retryable is False


class TestExecuteHttpTool:
    async def test_get_with_null_body_sends_no_body(self) -> None:
        captured: dict = {}

        def handler(request):
            captured["method"] = request.method
            captured["content"] = request.content
            import httpx

            return httpx.Response(200, text="ok")

        client = HttpxToolClient(transport=make_mock_transport(handler))
        node = FlowNode(
            id="n1",
            type="http_tool",
            config={"method": "GET", "url": "https://api.example.com/status"},
            outputs=["response"],
        )
        ctx = _ctx(adapters=AdapterRegistry(http=client))

        update = await execute_http_tool(node=node, state=_state(), ctx=ctx)

        assert update == {"current_text": "ok"}
        assert captured["method"] == "GET"
        assert captured["content"] == b""

    async def test_get_with_non_null_body_raises_config_validation_error_non_retryable(
        self,
    ) -> None:
        node = FlowNode(
            id="n1",
            type="http_tool",
            config={
                "method": "GET",
                "url": "https://api.example.com/status",
                "body": {"oops": "not allowed"},
            },
            outputs=["response"],
        )
        ctx = _ctx(adapters=AdapterRegistry())

        with pytest.raises(ConfigValidationError) as exc_info:
            await execute_http_tool(node=node, state=_state(), ctx=ctx)
        assert exc_info.value.retryable is False

    async def test_non_2xx_response_raises_http_tool_error_retryable_by_default(self) -> None:
        def handler(request):
            import httpx

            return httpx.Response(500, text="server exploded")

        client = HttpxToolClient(transport=make_mock_transport(handler))
        node = FlowNode(
            id="n1",
            type="http_tool",
            config={"method": "POST", "url": "https://api.example.com/x", "body": {"a": 1}},
            outputs=["response"],
        )
        ctx = _ctx(adapters=AdapterRegistry(http=client))

        with pytest.raises(HttpToolError) as exc_info:
            await execute_http_tool(node=node, state=_state(), ctx=ctx)
        assert exc_info.value.retryable is True

    async def test_authorization_header_injected_from_auth_env_var(self, monkeypatch) -> None:
        monkeypatch.setenv("MY_TOOL_TOKEN", "secret-token-value")
        captured: dict = {}

        def handler(request):
            import httpx

            captured["headers"] = dict(request.headers)
            return httpx.Response(200, text="ok")

        client = HttpxToolClient(transport=make_mock_transport(handler))
        node = FlowNode(
            id="n1",
            type="http_tool",
            config={
                "method": "GET",
                "url": "https://api.example.com/x",
                "authEnvVar": "MY_TOOL_TOKEN",
            },
            outputs=["response"],
        )
        ctx = _ctx(adapters=AdapterRegistry(http=client))

        await execute_http_tool(node=node, state=_state(), ctx=ctx)

        assert captured["headers"]["authorization"] == "Bearer secret-token-value"

    async def test_variable_substitution_applies_to_url_headers_and_body(self) -> None:
        captured: dict = {}

        def handler(request):
            import httpx

            captured["url"] = str(request.url)
            captured["headers"] = dict(request.headers)
            captured["content"] = request.content
            return httpx.Response(200, text="ok")

        client = HttpxToolClient(transport=make_mock_transport(handler))
        node = FlowNode(
            id="n1",
            type="http_tool",
            config={
                "method": "POST",
                "url": "https://api.example.com/users/{{userId}}/message",
                "headers": {"X-Session": "{{session}}"},
                "body": {"message": "{{text}}"},
            },
            outputs=["response"],
        )
        ctx = _ctx(adapters=AdapterRegistry(http=client))

        await execute_http_tool(
            node=node,
            state=_state(variables={"userId": "u-42", "session": "sess-99"}, current_text="hola"),
            ctx=ctx,
        )

        # GOTCHA regression: pydantic's AnyUrl percent-encodes `{{`/`}}` in a
        # URL PATH segment (but not host/query/fragment) when re-serialized
        # via str(config.url) — verified empirically during this batch. The
        # node executor must substitute against the RAW node.config["url"]
        # string, never the re-serialized AnyUrl, or this assertion fails
        # with a mangled "%7B%7BuserId%7D%7D" in the URL.
        assert captured["url"] == "https://api.example.com/users/u-42/message"
        assert captured["headers"]["x-session"] == "sess-99"
        assert captured["content"] == b'{"message":"hola"}'

    async def test_dotted_variables_reference_resolves_via_shared_templating(self) -> None:
        """Regression guard for wiring `templating.py` in: the legacy local
        substitution only understood flat top-level names, never
        `{{variables.foo}}` dotted references."""
        captured: dict = {}

        def handler(request):
            import httpx

            captured["url"] = str(request.url)
            return httpx.Response(200, text="ok")

        client = HttpxToolClient(transport=make_mock_transport(handler))
        node = FlowNode(
            id="n1",
            type="http_tool",
            config={"method": "GET", "url": "https://api.example.com/users/{{variables.user.id}}"},
            outputs=["response"],
        )
        ctx = _ctx(adapters=AdapterRegistry(http=client))

        await execute_http_tool(
            node=node,
            state=_state(variables={"user": {"id": "u-99"}}),
            ctx=ctx,
        )

        assert captured["url"] == "https://api.example.com/users/u-99"


class TestAuth:
    async def test_declarative_bearer_auth_injects_authorization_header(self, monkeypatch) -> None:
        monkeypatch.setenv("BEARER_TOKEN_VAR", "bearer-secret")
        captured: dict = {}

        def handler(request):
            import httpx

            captured["headers"] = dict(request.headers)
            return httpx.Response(200, text="ok")

        client = HttpxToolClient(transport=make_mock_transport(handler))
        node = FlowNode(
            id="n1",
            type="http_tool",
            config={
                "method": "GET",
                "url": "https://api.example.com/x",
                "auth": {"type": "bearer", "envVar": "BEARER_TOKEN_VAR"},
            },
            outputs=["response"],
        )
        ctx = _ctx(adapters=AdapterRegistry(http=client))

        await execute_http_tool(node=node, state=_state(), ctx=ctx)

        assert captured["headers"]["authorization"] == "Bearer bearer-secret"

    async def test_declarative_api_key_header_auth_injects_named_header(self, monkeypatch) -> None:
        monkeypatch.setenv("API_KEY_VAR", "api-key-secret")
        captured: dict = {}

        def handler(request):
            import httpx

            captured["headers"] = dict(request.headers)
            return httpx.Response(200, text="ok")

        client = HttpxToolClient(transport=make_mock_transport(handler))
        node = FlowNode(
            id="n1",
            type="http_tool",
            config={
                "method": "GET",
                "url": "https://api.example.com/x",
                "auth": {
                    "type": "api-key-header",
                    "envVar": "API_KEY_VAR",
                    "headerName": "X-Api-Key",
                },
            },
            outputs=["response"],
        )
        ctx = _ctx(adapters=AdapterRegistry(http=client))

        await execute_http_tool(node=node, state=_state(), ctx=ctx)

        assert captured["headers"]["x-api-key"] == "api-key-secret"

    async def test_declarative_auth_wins_over_legacy_auth_env_var(self, monkeypatch) -> None:
        """Auth resolution order (design.md): `config.auth` first, then the
        legacy `authEnvVar` only as a fallback for configs without it."""
        monkeypatch.setenv("NEW_AUTH_VAR", "new-secret")
        monkeypatch.setenv("LEGACY_AUTH_VAR", "legacy-secret")
        captured: dict = {}

        def handler(request):
            import httpx

            captured["headers"] = dict(request.headers)
            return httpx.Response(200, text="ok")

        client = HttpxToolClient(transport=make_mock_transport(handler))
        node = FlowNode(
            id="n1",
            type="http_tool",
            config={
                "method": "GET",
                "url": "https://api.example.com/x",
                "authEnvVar": "LEGACY_AUTH_VAR",
                "auth": {"type": "bearer", "envVar": "NEW_AUTH_VAR"},
            },
            outputs=["response"],
        )
        ctx = _ctx(adapters=AdapterRegistry(http=client))

        await execute_http_tool(node=node, state=_state(), ctx=ctx)

        assert captured["headers"]["authorization"] == "Bearer new-secret"

    async def test_missing_auth_secret_raises_missing_secret_error(self, monkeypatch) -> None:
        from flow_executor.errors import MissingSecretError

        monkeypatch.delenv("DOES_NOT_EXIST_AUTH_VAR", raising=False)
        node = FlowNode(
            id="n1",
            type="http_tool",
            config={
                "method": "GET",
                "url": "https://api.example.com/x",
                "auth": {"type": "bearer", "envVar": "DOES_NOT_EXIST_AUTH_VAR"},
            },
            outputs=["response"],
        )
        ctx = _ctx(adapters=AdapterRegistry())

        with pytest.raises(MissingSecretError):
            await execute_http_tool(node=node, state=_state(), ctx=ctx)


class TestResponseMappings:
    async def test_mapping_extracts_nested_field_into_variables(self) -> None:
        def handler(request):
            import httpx

            return httpx.Response(200, json={"data": {"id": "abc"}})

        client = HttpxToolClient(transport=make_mock_transport(handler))
        node = FlowNode(
            id="n1",
            type="http_tool",
            config={
                "method": "GET",
                "url": "https://api.example.com/x",
                "responseMappings": [{"path": "data.id", "variable": "ref"}],
            },
            outputs=["response"],
        )
        ctx = _ctx(adapters=AdapterRegistry(http=client))

        update = await execute_http_tool(node=node, state=_state(variables={"keep": "me"}), ctx=ctx)

        assert update["variables"] == {"keep": "me", "ref": "abc"}
        # replaceText is still the default outputMode alongside mappings.
        assert "current_text" in update

    async def test_mapping_with_missing_path_raises_config_validation_error(self) -> None:
        def handler(request):
            import httpx

            return httpx.Response(200, json={"data": {}})

        client = HttpxToolClient(transport=make_mock_transport(handler))
        node = FlowNode(
            id="n1",
            type="http_tool",
            config={
                "method": "GET",
                "url": "https://api.example.com/x",
                "responseMappings": [{"path": "data.missing", "variable": "ref"}],
            },
            outputs=["response"],
        )
        ctx = _ctx(adapters=AdapterRegistry(http=client))

        with pytest.raises(ConfigValidationError) as exc_info:
            await execute_http_tool(node=node, state=_state(), ctx=ctx)
        assert exc_info.value.retryable is False


class TestOutputModes:
    async def test_replace_text_is_the_default_mode(self) -> None:
        def handler(request):
            import httpx

            return httpx.Response(200, text="fresh body")

        client = HttpxToolClient(transport=make_mock_transport(handler))
        node = FlowNode(
            id="n1",
            type="http_tool",
            config={"method": "GET", "url": "https://api.example.com/x"},
            outputs=["response"],
        )
        ctx = _ctx(adapters=AdapterRegistry(http=client))

        update = await execute_http_tool(node=node, state=_state(current_text="old"), ctx=ctx)

        assert update == {"current_text": "fresh body"}

    async def test_preserve_text_mode_leaves_current_text_untouched(self) -> None:
        def handler(request):
            import httpx

            return httpx.Response(200, text="fresh body")

        client = HttpxToolClient(transport=make_mock_transport(handler))
        node = FlowNode(
            id="n1",
            type="http_tool",
            config={
                "method": "GET",
                "url": "https://api.example.com/x",
                "outputMode": "preserveText",
            },
            outputs=["response"],
        )
        ctx = _ctx(adapters=AdapterRegistry(http=client))

        update = await execute_http_tool(node=node, state=_state(current_text="old"), ctx=ctx)

        assert "current_text" not in update

    async def test_store_body_mode_writes_parsed_body_into_output_variable(self) -> None:
        def handler(request):
            import httpx

            return httpx.Response(200, json={"ok": True, "count": 2})

        client = HttpxToolClient(transport=make_mock_transport(handler))
        node = FlowNode(
            id="n1",
            type="http_tool",
            config={
                "method": "GET",
                "url": "https://api.example.com/x",
                "outputMode": "storeBody",
                "outputVariable": "apiResult",
            },
            outputs=["response"],
        )
        ctx = _ctx(adapters=AdapterRegistry(http=client))

        update = await execute_http_tool(node=node, state=_state(variables={}), ctx=ctx)

        assert "current_text" not in update
        assert update["variables"] == {"apiResult": {"ok": True, "count": 2}}

    async def test_store_body_mode_falls_back_to_raw_text_for_non_json_response(self) -> None:
        def handler(request):
            import httpx

            return httpx.Response(200, text="plain text response")

        client = HttpxToolClient(transport=make_mock_transport(handler))
        node = FlowNode(
            id="n1",
            type="http_tool",
            config={
                "method": "GET",
                "url": "https://api.example.com/x",
                "outputMode": "storeBody",
                "outputVariable": "apiResult",
            },
            outputs=["response"],
        )
        ctx = _ctx(adapters=AdapterRegistry(http=client))

        update = await execute_http_tool(node=node, state=_state(), ctx=ctx)

        assert update["variables"]["apiResult"] == "plain text response"

    async def test_store_body_without_output_variable_fails_config_validation(self) -> None:
        node = FlowNode(
            id="n1",
            type="http_tool",
            config={
                "method": "GET",
                "url": "https://api.example.com/x",
                "outputMode": "storeBody",
            },
            outputs=["response"],
        )
        ctx = _ctx(adapters=AdapterRegistry())

        with pytest.raises(ConfigValidationError) as exc_info:
            await execute_http_tool(node=node, state=_state(), ctx=ctx)
        assert exc_info.value.retryable is False


class TestHttpToolsRobust:
    async def test_retries_on_503_then_succeeds(self) -> None:
        calls = {"n": 0}

        def handler(request):
            import httpx

            calls["n"] += 1
            if calls["n"] < 3:
                return httpx.Response(503, text="busy")
            return httpx.Response(200, text="ok")

        client = HttpxToolClient(transport=make_mock_transport(handler))
        node = FlowNode(
            id="n1",
            type="http_tool",
            config={
                "method": "GET",
                "url": "https://api.example.com/status",
                "retry": {"maxRetries": 3, "backoffMs": 0, "retryOnStatuses": [503]},
            },
            outputs=["response"],
        )
        ctx = _ctx(adapters=AdapterRegistry(http=client))
        update = await execute_http_tool(node=node, state=_state(), ctx=ctx)
        assert update["current_text"] == "ok"
        assert calls["n"] == 3

    async def test_continue_on_404_sets_http_vars(self) -> None:
        def handler(request):
            import httpx

            return httpx.Response(404, text="missing")

        client = HttpxToolClient(transport=make_mock_transport(handler))
        node = FlowNode(
            id="n1",
            type="http_tool",
            config={
                "method": "GET",
                "url": "https://api.example.com/item",
                "errorPolicy": {"onNonSuccess": "continue"},
            },
            outputs=["response"],
        )
        ctx = _ctx(adapters=AdapterRegistry(http=client))
        update = await execute_http_tool(node=node, state=_state(), ctx=ctx)
        assert update["variables"]["_httpOk"] is False
        assert update["variables"]["_httpStatus"] == 404
        assert "_httpError" in update["variables"]
        assert update["current_text"] == "missing"

    async def test_success_statuses_treats_404_as_ok(self) -> None:
        def handler(request):
            import httpx

            return httpx.Response(404, json={"found": False})

        client = HttpxToolClient(transport=make_mock_transport(handler))
        node = FlowNode(
            id="n1",
            type="http_tool",
            config={
                "method": "GET",
                "url": "https://api.example.com/item",
                "outputMode": "storeBody",
                "outputVariable": "payload",
                "errorPolicy": {
                    "onNonSuccess": "fail",
                    "successStatuses": [200, 404],
                },
            },
            outputs=["response"],
        )
        ctx = _ctx(adapters=AdapterRegistry(http=client))
        update = await execute_http_tool(node=node, state=_state(), ctx=ctx)
        assert update["variables"]["payload"] == {"found": False}
        assert update["variables"]["_httpOk"] is True
        assert update["variables"]["_httpStatus"] == 404
