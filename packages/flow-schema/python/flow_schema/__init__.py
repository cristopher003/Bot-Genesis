"""flow_schema — canonical JSON Schema (draft 2020-12) contracts for
canvas.json / flow.ir.json / manifest.json / variables.schema.json, plus
generated Pydantic v2 models and jsonschema runtime validators.

Consumers: apps/runtime-api, apps/standalone-runtime (uv workspace path dep).
TS mirror: @bot-genesis/flow-schema — see ../../src/index.ts for the
equivalent TypeScript surface.
"""

from __future__ import annotations

from .generated.models import (
    Canvas,
    CanvasEdge,
    CanvasNode,
    Channel,
    FlowEdge,
    FlowIr,
    FlowNode,
    Manifest,
    Policies,
    PortRef,
    Position,
    Runtime,
    Type,
    VariableDeclaration,
    VariablesManifest,
    VariablesType,
    Viewport,
)
from .schemas import SCHEMA_VERSION
from .validators import (
    ValidationResult,
    validate_canvas,
    validate_flow_ir,
    validate_manifest,
    validate_variables,
)

__all__ = [
    "SCHEMA_VERSION",
    "Canvas",
    "CanvasEdge",
    "CanvasNode",
    "Channel",
    "FlowEdge",
    "FlowIr",
    "FlowNode",
    "Manifest",
    "Policies",
    "PortRef",
    "Position",
    "Runtime",
    "Type",
    "ValidationResult",
    "VariableDeclaration",
    "VariablesManifest",
    "VariablesType",
    "Viewport",
    "validate_canvas",
    "validate_flow_ir",
    "validate_manifest",
    "validate_variables",
]
