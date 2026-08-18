"""flow_executor.errors — the FlowExecutionError hierarchy.

Retryability is a property of the ERROR, not the caller (design.md's
"Policies are enforced by our own wrapper, NOT by LangGraph's native
primitives" decision, and its retryability table): a deterministic failure
(unknown node type, unknown provider, a missing secret, an invalid
provider config, an unresolved {{variable}} placeholder) must fail
immediately rather than burn the whole retry budget on nothing, while a
transport-shaped failure (an adapter's own exception, an HTTP-tool
non-2xx/transport error, an attempt timeout) legitimately deserves a
retry. `is_retryable()` is the single place that answers "should the
per-attempt loop in compiler.py try again?" for ANY exception, ours or a
third party's.
"""

from __future__ import annotations


class FlowExecutionError(Exception):
    """Base class for every exception this package raises on purpose.
    Carries the `retryable` flag explicitly rather than relying on
    exception *type* alone — see design.md's retryability table.
    """

    def __init__(self, message: str, *, retryable: bool) -> None:
        super().__init__(message)
        self.retryable = retryable


class CompilationError(FlowExecutionError):
    """Raised by compile_flow() for a structurally invalid FlowIr (duplicate
    node ids, a reserved-name collision, an edge to an unknown node, no
    entry node, or an empty flow). Never retryable: compilation happens
    once, before any node dispatch, so there is no retry loop to enter.
    """

    def __init__(self, message: str) -> None:
        super().__init__(message, retryable=False)


class NodeExecutionError(FlowExecutionError):
    """Raised by the policy wrapper (compiler._make_node_fn) once a node's
    retry budget is exhausted, or the failure was non-retryable to begin
    with (e.g. an unknown node type). Always constructed with
    retryable=False by its caller: by the time this is raised, the retry
    decision has already been made and acted on — there is nothing left
    that would retry it again.
    """

    def __init__(self, *, node_id: str, message: str, retryable: bool) -> None:
        super().__init__(f"node {node_id!r}: {message}", retryable=retryable)
        self.node_id = node_id


class ProviderNotFoundError(FlowExecutionError):
    """config.provider names no registered adapter. Non-retryable: retrying
    a lookup miss against the same static registry three times is pure
    waste — the provider will not appear mid-retry.
    """

    def __init__(self, message: str, *, retryable: bool = False) -> None:
        super().__init__(message, retryable=retryable)


class MissingSecretError(FlowExecutionError):
    """apiKeyEnvVar/authEnvVar names an environment variable that is not
    set. Non-retryable, and the message carries the variable NAME ONLY —
    never a value (ADR-0009) — see adapters.resolve_secret.
    """

    def __init__(self, message: str, *, retryable: bool = False) -> None:
        super().__init__(message, retryable=retryable)


class ConfigValidationError(FlowExecutionError):
    """FlowNode.config failed to parse into its provider-contracts Pydantic
    model (config.coerce_config), or an adapter-level config coherence
    check failed (e.g. an http_tool GET node with a non-null body).
    Non-retryable: a malformed config does not become well-formed on retry.
    """

    def __init__(self, message: str, *, retryable: bool = False) -> None:
        super().__init__(message, retryable=retryable)


class UnresolvedVariableError(FlowExecutionError):
    """A {{variable}} placeholder in an http_tool node's url/headers/body has
    no matching entry in the execution-time variable scope. Non-retryable:
    the same scope is used on every attempt, so retrying cannot resolve it.
    """

    def __init__(self, message: str, *, retryable: bool = False) -> None:
        super().__init__(message, retryable=retryable)


class HttpToolError(FlowExecutionError):
    """An http_tool call failed at the transport level (connection error,
    DNS failure) or returned a non-2xx status. Retryable BY DEFAULT — per
    design.md's retryability table, a transport error or a non-2xx
    response is exactly the class of failure retries exist for.
    """

    def __init__(self, message: str, *, retryable: bool = True) -> None:
        super().__init__(message, retryable=retryable)


def is_retryable(exc: BaseException) -> bool:
    """Single place that decides "does this failure deserve another
    attempt?" for ANY exception — ours or a third-party adapter's own.

    - `TimeoutError` (raised by `asyncio.wait_for` when an attempt's
      per-node timeout trips) is always retryable.
    - Any of OUR `FlowExecutionError` subclasses carries its own explicit
      `retryable` flag — trust it.
    - Anything else (an adapter's arbitrary exception, a network error, a
      provider 5xx wrapped by an SDK) defaults to retryable=True:
      design.md's table lists "adapter raised (network, provider 5xx,
      arbitrary exception)" as Yes-retryable, and we cannot enumerate every
      SDK's exception hierarchy in advance.
    """
    if isinstance(exc, TimeoutError):
        return True
    if isinstance(exc, FlowExecutionError):
        return exc.retryable
    return True
