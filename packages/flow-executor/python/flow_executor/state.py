"""flow_executor.state — the shared LangGraph state schema every node reads
from and writes to. `FlowIr` itself has no state model at all; this is the
piece the compiler must invent (design.md §1).

Deliberately flat and fixed (not a per-flow generated shape): a fixed
TypedDict is introspectable, type-checkable, and keeps node executors
decoupled from each other.
"""

from __future__ import annotations

import operator
from typing import Annotated, Literal, TypeAlias, TypedDict

JSONScalar: TypeAlias = None | bool | int | float | str
JSONValue: TypeAlias = JSONScalar | list["JSONValue"] | dict[str, "JSONValue"]


class NodeTrace(TypedDict):
    """One entry of ExecutionResult.node_traces. Shape is deliberately
    JSON-serializable end-to-end: it is emitted as a structured log line AND
    returned in the ExecutionResult, so it must never carry bytes or a
    provider SDK object. `error` is a SUMMARY string, never raw audio or a
    resolved secret.
    """

    node_id: str
    node_type: str
    status: Literal["success", "error"]
    attempts: int
    duration_ms: float
    error: str | None


def _last_write_wins(_left: JSONValue, right: JSONValue) -> JSONValue:
    """Reducer for scalar channels.

    REQUIRED, not cosmetic: LangGraph raises InvalidUpdateError when more
    than one node writes the same un-reduced key within a single superstep.
    State branching rejects parallel fan-out and merge before compilation,
    therefore this pure right-biased reducer has a single deterministic
    writer in every superstep.
    """
    return right


def _merge_traces(left: dict[str, NodeTrace], right: dict[str, NodeTrace]) -> dict[str, NodeTrace]:
    return {**left, **right}


def _replace_messages(
    _left: list[dict[str, JSONValue]], right: list[dict[str, JSONValue]]
) -> list[dict[str, JSONValue]]:
    return right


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
    variables: Annotated[dict[str, JSONValue], _last_write_wins]
    session_id: str
    current_text: Annotated[str, _last_write_wins]
    audio: Annotated[bytes | None, _last_write_wins]
    outbound_messages: Annotated[list[dict[str, JSONValue]], _replace_messages]
    node_traces: Annotated[dict[str, NodeTrace], _merge_traces]
    failures: Annotated[list[str], operator.add]
