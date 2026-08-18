"""flow_executor — the shared Flow IR execution engine (REAL, design.md).

Reserves and now fulfills the canonical `execute(flow_ir) ->
ExecutionResult` contract shared by `apps/runtime-api` (in-platform
execution) and `apps/standalone-runtime` (exported, independently
deployable bundle) so both apps depend on the exact same executor
implementation as a normal uv-workspace path dependency, instead of
`standalone-runtime` coupling to `runtime-api`'s internals (see
design.md's "RESOLVED (user decision)" changelog entry).

Real implementation: a bounded `FlowIr -> LangGraph StateGraph` compiler
(`compiler.py`) dispatches each of the 6 base node kinds
(`nodes/__init__.py`'s `NODE_EXECUTORS`) to a real `openai`-backed adapter
(`adapters/`), with flow-global timeout/retry policy enforced by our own
wrapper (not LangGraph's native primitives — see design.md's ADR-worthy
decisions). `execute()` never raises for a schema-valid `FlowIr`; every
failure is mapped to `ExecutionResult(status="error", ...)`.

Consumers: apps/runtime-api, apps/standalone-runtime (uv workspace path
dep). Depends on: packages/flow-schema, packages/provider-contracts,
packages/observability (all uv workspace path deps).
"""

from __future__ import annotations

from .adapters import (
    AdapterRegistry,
    HttpToolClient,
    LlmAdapter,
    SttAdapter,
    TtsAdapter,
)
from .executor import ExecutionResult, aexecute, execute
from .plugins import (
    PluginLoadError,
    compute_plugin_signature,
    load_plugin_directory,
    load_plugins_from_env,
    register_node_executor,
)
from .sessions import (
    DEFAULT_MAX_VARIABLES_BYTES,
    DEFAULT_TTL_SECONDS,
    AWAIT_EXTERNAL_KEY,
    END_SESSION_KEY,
    SessionStore,
    SessionVariablesTooLargeError,
    SqliteSessionStore,
    await_external_payload,
    merge_session_variables,
    resolve_idle_timeout_seconds,
    resolve_max_variables_bytes,
    resolve_ttl_seconds,
    resolve_wire_status,
    should_await_external,
    should_end_session,
)

__all__ = [
    "AdapterRegistry",
    "DEFAULT_MAX_VARIABLES_BYTES",
    "DEFAULT_TTL_SECONDS",
    "AWAIT_EXTERNAL_KEY",
    "END_SESSION_KEY",
    "ExecutionResult",
    "HttpToolClient",
    "LlmAdapter",
    "PluginLoadError",
    "SessionStore",
    "SessionVariablesTooLargeError",
    "SqliteSessionStore",
    "SttAdapter",
    "TtsAdapter",
    "aexecute",
    "await_external_payload",
    "compute_plugin_signature",
    "execute",
    "load_plugin_directory",
    "load_plugins_from_env",
    "merge_session_variables",
    "register_node_executor",
    "resolve_idle_timeout_seconds",
    "resolve_max_variables_bytes",
    "resolve_ttl_seconds",
    "resolve_wire_status",
    "should_await_external",
    "should_end_session",
]
