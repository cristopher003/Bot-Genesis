"""Load and validate a canonical four-file bot bundle from local storage.

Never contacts Control Plane or a database. Reuses flow_schema validators
and checks required environment variable names before execution.
"""

from __future__ import annotations

import json
import os
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from flow_schema import (
    SCHEMA_VERSION,
    Canvas,
    FlowIr,
    Manifest,
    VariablesManifest,
    validate_canvas,
    validate_flow_ir,
    validate_manifest,
    validate_variables,
)

from . import __version__
from .errors import BundleDiagnostic, BundleLoadError

BUNDLE_FILENAMES = (
    "canvas.json",
    "flow.ir.json",
    "manifest.json",
    "variables.schema.json",
)

# Sidecars allowed beside the four JSON docs in a deploy directory; ignored.
# ZIP/HTTP import still requires exactly the four canonical files.
#
# ".whatsapp_idempotency.sqlite3" (whatsapp/idempotency.py's
# DEFAULT_IDEMPOTENCY_DB_FILENAME) is the whatsapp channel's default
# message-id dedup store when the operator has not set WHATSAPP_STATE_DIR —
# it is written directly into BUNDLE_DIR at runtime (not part of the
# exported bundle), so a restart must not fail the "unknown file" gate
# below. Default journal mode leaves no `-journal`/`-wal` sidecar at rest
# (see idempotency.py), so only the single filename needs allowlisting.
OPTIONAL_DIRECTORY_SIDECARS = frozenset(
    {
        ".env.example",
        "README.md",
        "Dockerfile",
        "input.json",
        ".whatsapp_idempotency.sqlite3",
        ".conversation_sessions.sqlite3",
    }
)

_NODE_PORTS: dict[str, tuple[tuple[str, ...], tuple[str, ...]]] = {
    "chat_input": ((), ("text",)),
    "llm": (("text",), ("response",)),
    "stt": (("audio",), ("text",)),
    "tts": (("text",), ("audio",)),
    "http_tool": (("request",), ("response",)),
    "chat_output": (("response",), ()),
    "text_response": (("text",), ("text",)),
    "await_external": (("in",), ("out",)),
    "channel_response": (("text",), ("text",)),
    "delay": (("in",), ("out",)),
    "fork": (("in",), ()),
    "merge": ((), ("out",)),
    "loop": (("in",), ("body", "done")),
    "subflow": (("in",), ("out",)),
    "set_variable": (("in",), ("out",)),
    "if_else": (("in",), ("true", "false")),
    "switch": (("in",), ("default",)),
}


def register_node_ports(
    node_type: str,
    inputs: tuple[str, ...] | list[str],
    outputs: tuple[str, ...] | list[str],
) -> None:
    """Register ports for a plugin node type (standalone canvas equivalence)."""
    _NODE_PORTS[node_type] = (tuple(inputs), tuple(outputs))
# "whatsapp" is servable (see `standalone_runtime.whatsapp`, registered via
# `channels.register_channel`) even though it is gated further at runtime by
# `WHATSAPP_ENABLED` — that gate is a feature flag the operator controls,
# not a capability the runtime lacks, so it belongs in this allowlist
# (unlike "voice", which genuinely has no port yet).
_SERVED_CHANNELS = frozenset({"api", "webchat", "whatsapp"})


@dataclass(slots=True, frozen=True)
class LoadedBundle:
    canvas: Canvas
    flow_ir: FlowIr
    manifest: Manifest
    variables: VariablesManifest
    directory: Path


def _diag(
    code: str,
    message: str,
    *,
    field: str | None = None,
    path: str | None = None,
    details: list[Any] | None = None,
) -> BundleDiagnostic:
    return BundleDiagnostic(code=code, message=message, field=field, path=path, details=details or [])


def _read_json(path: Path, diagnostics: list[BundleDiagnostic]) -> Any | None:
    if path.is_symlink():
        diagnostics.append(_diag("SYMLINK", "Symlink entries are not allowed", path=path.name))
        return None
    try:
        text = path.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        diagnostics.append(_diag("BINARY_PAYLOAD", "Entry is not valid UTF-8", path=path.name))
        return None
    except OSError as exc:
        diagnostics.append(_diag("READ_ERROR", f"Unable to read {path.name}: {exc}", path=path.name))
        return None
    if "\x00" in text:
        diagnostics.append(_diag("BINARY_PAYLOAD", "Binary content is not allowed", path=path.name))
        return None
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        diagnostics.append(_diag("INVALID_JSON", "Entry is not valid JSON", path=path.name))
        return None


# Canvas/FlowIR may be 2026-02 (control nodes); manifest/variables stay on SCHEMA_VERSION.
_ALLOWED_DOC_SCHEMA_VERSIONS = frozenset({SCHEMA_VERSION, "2026-02"})


def _check_schema_version(doc: Mapping[str, Any], field: str, diagnostics: list[BundleDiagnostic]) -> None:
    version = doc.get("schemaVersion")
    allowed = _ALLOWED_DOC_SCHEMA_VERSIONS
    if field.startswith("manifest.") or field.startswith("variables."):
        allowed = frozenset({SCHEMA_VERSION})
    if version not in allowed:
        diagnostics.append(
            _diag(
                "UNSUPPORTED_SCHEMA",
                f'Unsupported schemaVersion "{version}"',
                field=field,
            )
        )


def _assert_required_env(
    variables: VariablesManifest,
    environ: Mapping[str, str],
    diagnostics: list[BundleDiagnostic],
) -> None:
    for declaration in variables.required:
        name = declaration.name
        value = environ.get(name)
        if value is None or str(value).strip() == "":
            diagnostics.append(
                _diag(
                    "MISSING_ENV",
                    f"Required environment variable '{name}' is absent or blank",
                    field=name,
                    path=name,
                )
            )


def _semver_tuple(value: str) -> tuple[int, int, int]:
    return tuple(int(part) for part in value.split("."))  # type: ignore[return-value]


def _assert_runtime_compatible(manifest: Manifest, diagnostics: list[BundleDiagnostic]) -> None:
    minimum = manifest.runtime.minVersion
    if _semver_tuple(minimum) > _semver_tuple(__version__):
        diagnostics.append(
            _diag(
                "RUNTIME_TOO_OLD",
                f"Bundle requires standalone runtime >= {minimum}; installed version is {__version__}",
                field="manifest.runtime.minVersion",
            )
        )
    declared = {
        channel.value if hasattr(channel, "value") else str(channel)
        for channel in manifest.channels
    }
    unsupported = sorted(declared - _SERVED_CHANNELS)
    if unsupported:
        diagnostics.append(
            _diag(
                "UNSUPPORTED_CHANNEL",
                f"Runtime does not serve declared channel(s): {', '.join(unsupported)}",
                field="manifest.channels",
            )
        )


def _named_routes(raw: Any) -> tuple[str, ...]:
    if not isinstance(raw, list):
        return ()
    names: list[str] = []
    for item in raw:
        if isinstance(item, str) and item:
            names.append(item)
        elif isinstance(item, dict) and isinstance(item.get("name"), str) and item["name"]:
            names.append(item["name"])
    return tuple(names)


def _ports_for_canvas_node(node: Any) -> tuple[tuple[str, ...], tuple[str, ...]] | None:
    ports = _NODE_PORTS.get(node.type)
    if ports is None:
        return None
    data = node.data if isinstance(node.data, dict) else {}
    if node.type == "switch":
        cases = data.get("cases") or []
        routes = tuple(
            str(case["route"])
            for case in cases
            if isinstance(case, dict) and isinstance(case.get("route"), str)
        )
        return (("in",), (*routes, "default"))
    if node.type == "fork":
        return (("in",), _named_routes(data.get("branches")))
    if node.type == "merge":
        return (_named_routes(data.get("expectedInputs")), ("out",))
    return ports


def _assert_canvas_flow_equivalence(
    canvas: Canvas,
    flow_ir: FlowIr,
    diagnostics: list[BundleDiagnostic],
) -> None:
    definitions: dict[str, tuple[tuple[str, ...], tuple[str, ...]]] = {}
    for node in sorted(canvas.nodes, key=lambda item: item.id):
        ports = _ports_for_canvas_node(node)
        if ports is None:
            diagnostics.append(
                _diag(
                    "UNKNOWN_NODE",
                    f'Canvas node "{node.id}" uses unsupported type "{node.type}"',
                    field=f"canvas.nodes[{node.id}].type",
                )
            )
            continue
        definitions[node.id] = ports
    if diagnostics:
        return

    expected_nodes = [
        {
            "id": node.id,
            "type": node.type,
            "config": node.data,
            "inputs": list(definitions[node.id][0]),
            "outputs": list(definitions[node.id][1]),
        }
        for node in sorted(canvas.nodes, key=lambda item: item.id)
    ]
    expected_edges: list[dict[str, Any]] = []
    for edge in sorted(canvas.edges, key=lambda item: item.id):
        source = definitions.get(edge.source)
        target = definitions.get(edge.target)
        if (
            source is None
            or target is None
            or edge.sourceHandle not in source[1]
            or edge.targetHandle not in target[0]
        ):
            diagnostics.append(
                _diag(
                    "INVALID_CANVAS_EDGE",
                    f'Canvas edge "{edge.id}" references missing or incompatible ports',
                    field=f"canvas.edges[{edge.id}]",
                )
            )
            continue
        expected_edges.append(
            {
                "from": {"node": edge.source, "port": edge.sourceHandle},
                "to": {"node": edge.target, "port": edge.targetHandle},
            }
        )
    actual_nodes = [
        node.model_dump(mode="json", exclude_none=True)
        for node in flow_ir.nodes
    ]
    actual_edges = [
        edge.model_dump(mode="json", by_alias=True, exclude_none=True)
        for edge in flow_ir.edges
    ]
    if expected_nodes != actual_nodes or expected_edges != actual_edges:
        diagnostics.append(
            _diag(
                "FLOW_IR_MISMATCH",
                "flow.ir.json does not match deterministic Canvas compilation",
                field="flowIr",
            )
        )


def load_bundle(path: str | Path, environ: Mapping[str, str] | None = None) -> LoadedBundle:
    """Load the four canonical JSON files, validate schemas, and check env names."""
    directory = Path(path).resolve()
    diagnostics: list[BundleDiagnostic] = []
    env: Mapping[str, str] = environ if environ is not None else os.environ

    if directory.is_symlink():
        raise BundleLoadError([_diag("SYMLINK", "Bundle directory must not be a symlink", path=str(directory))])
    if not directory.is_dir():
        raise BundleLoadError([_diag("NOT_A_DIRECTORY", "Bundle path is not a directory", path=str(directory))])

    present = {entry.name for entry in directory.iterdir()}
    for name in present:
        entry = directory / name
        if entry.is_symlink():
            diagnostics.append(_diag("SYMLINK", "Symlink entries are not allowed", path=name))
        elif entry.is_dir():
            diagnostics.append(_diag("UNKNOWN_FILE", "Nested directories are not allowed", path=name))
        elif name in OPTIONAL_DIRECTORY_SIDECARS:
            continue
        elif name not in BUNDLE_FILENAMES:
            diagnostics.append(_diag("UNKNOWN_FILE", "File not in allowlist", path=name))

    for required in BUNDLE_FILENAMES:
        if required not in present:
            diagnostics.append(_diag("MISSING_FILE", "Required file missing", path=required))

    if diagnostics:
        raise BundleLoadError(diagnostics)

    raw_canvas = _read_json(directory / "canvas.json", diagnostics)
    raw_flow = _read_json(directory / "flow.ir.json", diagnostics)
    raw_manifest = _read_json(directory / "manifest.json", diagnostics)
    raw_variables = _read_json(directory / "variables.schema.json", diagnostics)
    if diagnostics:
        raise BundleLoadError(diagnostics)

    canvas_result = validate_canvas(raw_canvas)
    if not canvas_result.valid or canvas_result.data is None:
        diagnostics.append(
            _diag(
                "INVALID_CANVAS",
                "canvas.json failed schema validation",
                field="canvas",
                details=list(canvas_result.errors or []),
            )
        )
    elif isinstance(raw_canvas, dict):
        _check_schema_version(raw_canvas, "canvas.schemaVersion", diagnostics)

    flow_result = validate_flow_ir(raw_flow)
    if not flow_result.valid or flow_result.data is None:
        diagnostics.append(
            _diag(
                "INVALID_FLOW_IR",
                "flow.ir.json failed schema validation",
                field="flowIr",
                details=list(flow_result.errors or []),
            )
        )
    elif isinstance(raw_flow, dict):
        _check_schema_version(raw_flow, "flowIr.schemaVersion", diagnostics)

    manifest_result = validate_manifest(raw_manifest)
    if not manifest_result.valid or manifest_result.data is None:
        diagnostics.append(
            _diag(
                "INVALID_MANIFEST",
                "manifest.json failed schema validation",
                field="manifest",
                details=list(manifest_result.errors or []),
            )
        )
    elif isinstance(raw_manifest, dict):
        _check_schema_version(raw_manifest, "manifest.schemaVersion", diagnostics)

    variables_result = validate_variables(raw_variables)
    if not variables_result.valid or variables_result.data is None:
        diagnostics.append(
            _diag(
                "INVALID_VARIABLES",
                "variables.schema.json failed schema validation",
                field="variables",
                details=list(variables_result.errors or []),
            )
        )
    elif isinstance(raw_variables, dict):
        _check_schema_version(raw_variables, "variables.schemaVersion", diagnostics)

    if diagnostics:
        raise BundleLoadError(diagnostics)

    assert canvas_result.data is not None
    assert flow_result.data is not None
    assert manifest_result.data is not None
    assert variables_result.data is not None

    canvas = Canvas.model_validate(canvas_result.data)
    flow_ir = FlowIr.model_validate(flow_result.data)
    manifest = Manifest.model_validate(manifest_result.data)
    variables = VariablesManifest.model_validate(variables_result.data)

    var_names = [item.name for item in variables.required]
    unique_sorted = sorted(set(var_names))
    if var_names != unique_sorted or list(manifest.requiredEnv) != unique_sorted:
        diagnostics.append(
            _diag(
                "REQUIRED_ENV_MISMATCH",
                "manifest.requiredEnv must equal ordered unique variables.required[].name",
                field="manifest.requiredEnv",
            )
        )

    if manifest.version != flow_ir.version:
        diagnostics.append(
            _diag(
                "VERSION_MISMATCH",
                "manifest.version must equal flowIr.version",
                field="manifest.version",
            )
        )
    _assert_runtime_compatible(manifest, diagnostics)
    _assert_canvas_flow_equivalence(canvas, flow_ir, diagnostics)
    _assert_required_env(variables, env, diagnostics)
    if diagnostics:
        raise BundleLoadError(diagnostics)

    return LoadedBundle(
        canvas=canvas,
        flow_ir=flow_ir,
        manifest=manifest,
        variables=variables,
        directory=directory,
    )
