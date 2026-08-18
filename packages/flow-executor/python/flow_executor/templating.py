"""Safe, non-executable templating shared by provider nodes."""

from __future__ import annotations

import json
import re
from collections.abc import Mapping
from typing import Any

from .errors import UnresolvedVariableError

_PLACEHOLDER = re.compile(r"\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}")
_WHOLE_PLACEHOLDER = re.compile(r"^\s*\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}\s*$")
_UNSAFE_SEGMENTS = {"__class__", "__dict__", "__globals__", "__proto__", "constructor", "prototype"}


def build_template_scope(
    *, input_text: str, current_text: str, variables: Mapping[str, Any]
) -> dict[str, Any]:
    """Build the canonical scope while retaining legacy top-level variables."""
    return {
        **variables,
        "variables": dict(variables),
        "input": input_text,
        "text": current_text,
    }


def _lookup(reference: str, scope: Mapping[str, Any], *, where: str) -> Any:
    # Exact lookup first preserves 2026-01 variables whose names contain dots.
    if reference in scope:
        return scope[reference]

    segments = reference.split(".")
    if any(not segment or segment in _UNSAFE_SEGMENTS for segment in segments):
        raise UnresolvedVariableError(
            f"unsafe or unresolved placeholder {{{{{reference}}}}} in {where}"
        )

    value: Any = scope
    for segment in segments:
        if isinstance(value, Mapping) and segment in value:
            value = value[segment]
        elif isinstance(value, list) and segment.isdecimal():
            index = int(segment)
            if index >= len(value):
                raise UnresolvedVariableError(
                    f"unresolved placeholder {{{{{reference}}}}} in {where}"
                )
            value = value[index]
        else:
            raise UnresolvedVariableError(
                f"unresolved placeholder {{{{{reference}}}}} in {where}"
            )
    return value


def stringify_template_value(value: Any) -> str:
    """Render JSON values deterministically when embedded into text."""
    if isinstance(value, str):
        return value
    if value is None or isinstance(value, (bool, dict, list)):
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    return str(value)


def resolve_template(value: str, scope: Mapping[str, Any], *, where: str) -> str:
    """Resolve placeholders to text without evaluating expressions."""

    def substitute(match: re.Match[str]) -> str:
        return stringify_template_value(_lookup(match.group(1), scope, where=where))

    return _PLACEHOLDER.sub(substitute, value)


def resolve_json_template(value: Any, scope: Mapping[str, Any], *, path: str = "body") -> Any:
    """Walk JSON, preserving a whole-placeholder value's native JSON type."""
    if isinstance(value, str):
        whole = _WHOLE_PLACEHOLDER.fullmatch(value)
        if whole:
            return _lookup(whole.group(1), scope, where=path)
        return resolve_template(value, scope, where=path)
    if isinstance(value, dict):
        return {
            key: resolve_json_template(item, scope, path=f"{path}.{key}")
            for key, item in value.items()
        }
    if isinstance(value, list):
        return [
            resolve_json_template(item, scope, path=f"{path}[{index}]")
            for index, item in enumerate(value)
        ]
    return value


#: A leading `.` before a name segment is consumed but NOT captured — it is
#: the separator between segments, never part of a segment's value. Each
#: match is anchored to immediately follow the previous one (enforced by
#: `extract_response_path`'s `match.start() != pos` check below); this is
#: what lets `data.user.id` split into three segments instead of colliding
#: into one run of alnum/underscore/hyphen characters. A prior version
#: stripped every `.` from the path before scanning it for parts, which
#: destroyed the very boundaries needed to split multi-segment dotted
#: paths — `extract_response_path(body, "data.user.id")` always raised
#: KeyError, no matter how deep `body` was. This pattern is scanned
#: against the RAW path instead.
_RESPONSE_PATH_PART = re.compile(r"\.?([A-Za-z0-9_-]+)|\[([0-9]+)\]")


def extract_response_path(value: Any, path: str) -> Any:
    """Read a schema-validated dotted/indexed path; no JSONPath or eval."""
    parts: list[tuple[str | None, str | None]] = []
    pos = 0
    for match in _RESPONSE_PATH_PART.finditer(path):
        if match.start() != pos:
            # A gap before this match means the text at `pos` matched
            # neither a name segment nor an index — e.g. a double dot
            # (`a..b`) or a leading/stray `.`.
            raise KeyError(path)
        parts.append((match.group(1), match.group(2)))
        pos = match.end()
    if not parts or pos != len(path):
        raise KeyError(path)

    current = value
    for name, index_text in parts:
        if name:
            if name in _UNSAFE_SEGMENTS or not isinstance(current, Mapping) or name not in current:
                raise KeyError(path)
            current = current[name]
        else:
            index = int(index_text)
            if not isinstance(current, list) or index >= len(current):
                raise KeyError(path)
            current = current[index]
    return current
