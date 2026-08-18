"""pytest suite for flow_schema: validate_flow_ir gate + Pydantic parse
round-trip, mirroring the Vitest suite in ../test/validators.test.ts against
the exact same schemas/*.json documents.
"""

from __future__ import annotations

from flow_schema import (
    SCHEMA_VERSION,
    FlowIr,
    Manifest,
    Type,
    VariableDeclaration,
    VariablesType,
    validate_canvas,
    validate_flow_ir,
    validate_manifest,
    validate_variables,
)

VALID_FLOW_IR = {
    "schemaVersion": "2026-01",
    "flowId": "bot-001",
    "version": "0.1.0",
    "nodes": [
        {"id": "n1", "type": "chat_input", "config": {}, "outputs": ["text"]},
        {
            "id": "n2",
            "type": "llm",
            "config": {"provider": "openai", "model": "gpt-4.1"},
            "inputs": ["text"],
            "outputs": ["response"],
        },
        {"id": "n3", "type": "chat_output", "config": {}, "inputs": ["response"]},
    ],
    "edges": [
        {"from": {"node": "n1", "port": "text"}, "to": {"node": "n2", "port": "text"}},
        {"from": {"node": "n2", "port": "response"}, "to": {"node": "n3", "port": "response"}},
    ],
    "policies": {"timeoutMs": 30000, "maxRetries": 1},
}

VALID_MANIFEST = {
    "botId": "bot-001",
    "name": "Bot Demo",
    "version": "0.1.0",
    "schemaVersion": "2026-01",
    "runtime": {"type": "standalone-python", "minVersion": "0.1.0"},
    "capabilities": ["llm", "chat"],
    "providers": {"llm": ["openai"]},
    "requiredEnv": ["OPENAI_API_KEY"],
    "channels": ["api", "webchat"],
}


def test_schema_version_const() -> None:
    assert SCHEMA_VERSION == "2026-01"


class TestValidateFlowIrGate:
    def test_accepts_valid_flow_ir(self) -> None:
        result = validate_flow_ir(VALID_FLOW_IR)
        assert result.valid is True
        assert result.errors == []

    def test_rejects_missing_required_field(self) -> None:
        broken = {k: v for k, v in VALID_FLOW_IR.items() if k != "schemaVersion"}
        result = validate_flow_ir(broken)
        assert result.valid is False
        assert any("schemaVersion" in e for e in result.errors)

    def test_rejects_wrong_schema_version(self) -> None:
        result = validate_flow_ir({**VALID_FLOW_IR, "schemaVersion": "1999-01"})
        assert result.valid is False

    def test_rejects_additional_properties(self) -> None:
        result = validate_flow_ir({**VALID_FLOW_IR, "unexpected": True})
        assert result.valid is False


class TestPydanticRoundTrip:
    def test_flow_ir_parses_after_gate_validation(self) -> None:
        gate = validate_flow_ir(VALID_FLOW_IR)
        assert gate.valid is True
        flow_ir = FlowIr.model_validate(gate.data)
        assert flow_ir.flowId == "bot-001"
        assert len(flow_ir.nodes) == 3
        # round-trip: dump back to a plain dict and re-validate against the gate
        dumped = flow_ir.model_dump(by_alias=True, mode="json")
        regate = validate_flow_ir(dumped)
        assert regate.valid is True

    def test_manifest_parses_after_gate_validation(self) -> None:
        gate = validate_manifest(VALID_MANIFEST)
        assert gate.valid is True
        manifest = Manifest.model_validate(gate.data)
        assert manifest.botId == "bot-001"
        assert manifest.runtime.type.value == "standalone-python"

    def test_manifest_rejects_empty_capabilities(self) -> None:
        result = validate_manifest({**VALID_MANIFEST, "capabilities": []})
        assert result.valid is False

    def test_manifest_rejects_invalid_channel(self) -> None:
        result = validate_manifest({**VALID_MANIFEST, "channels": ["sms"]})
        assert result.valid is False


class TestVariablesAndCanvas:
    def test_variables_manifest_accepts_prd_example_shape(self) -> None:
        result = validate_variables(
            {
                "schemaVersion": "2026-01",
                "required": [
                    {
                        "name": "OPENAI_API_KEY",
                        "type": "secret",
                        "description": "API key for OpenAI",
                    }
                ],
            }
        )
        assert result.valid is True

    def test_variables_manifest_rejects_bad_type_enum(self) -> None:
        result = validate_variables(
            {
                "schemaVersion": "2026-01",
                "required": [{"name": "X", "type": "not-a-real-type", "description": "d"}],
            }
        )
        assert result.valid is False

    def test_canvas_accepts_valid_document(self) -> None:
        result = validate_canvas(
            {
                "schemaVersion": "2026-01",
                "canvasId": "c1",
                "nodes": [
                    {"id": "n1", "type": "chat_input", "position": {"x": 0, "y": 0}, "data": {}}
                ],
                "edges": [],
            }
        )
        assert result.valid is True

    def test_canvas_accepts_control_nodes_under_schema_version_2026_02(self) -> None:
        result = validate_canvas(
            {
                "schemaVersion": "2026-02",
                "canvasId": "c1",
                "nodes": [
                    {
                        "id": "n1",
                        "type": "set_variable",
                        "position": {"x": 0, "y": 0},
                        "data": {"name": "flag", "value": {"kind": "literal", "value": True}},
                    },
                    {
                        "id": "n2",
                        "type": "switch",
                        "position": {"x": 200, "y": 0},
                        "data": {
                            "value": {"kind": "reference", "ref": {"source": "text"}},
                            "cases": [{"route": "gold", "equals": "gold"}],
                        },
                    },
                ],
                "edges": [],
            }
        )
        assert result.errors == []
        assert result.valid is True

    def test_canvas_rejects_control_node_under_schema_version_2026_01(self) -> None:
        result = validate_canvas(
            {
                "schemaVersion": "2026-01",
                "canvasId": "c1",
                "nodes": [
                    {"id": "n1", "type": "set_variable", "position": {"x": 0, "y": 0}, "data": {}}
                ],
                "edges": [],
            }
        )
        assert result.valid is False

    def test_canvas_rejects_switch_case_route_named_default(self) -> None:
        result = validate_canvas(
            {
                "schemaVersion": "2026-02",
                "canvasId": "c1",
                "nodes": [
                    {
                        "id": "n1",
                        "type": "switch",
                        "position": {"x": 0, "y": 0},
                        "data": {
                            "value": {"kind": "literal", "value": 1},
                            "cases": [{"route": "default", "equals": 1}],
                        },
                    }
                ],
                "edges": [],
            }
        )
        assert result.valid is False

    def test_flow_ir_accepts_2026_02_switch_node_with_dynamic_outputs(self) -> None:
        result = validate_flow_ir(
            {
                "schemaVersion": "2026-02",
                "flowId": "bot-001",
                "version": "0.1.0",
                "nodes": [
                    {
                        "id": "n1",
                        "type": "switch",
                        "config": {
                            "value": {"kind": "reference", "ref": {"source": "text"}},
                            "cases": [{"route": "gold", "equals": "gold"}],
                        },
                        "inputs": ["in"],
                        "outputs": ["gold", "default"],
                    }
                ],
                "edges": [],
            }
        )
        assert result.errors == []
        assert result.valid is True

    def test_flow_ir_rejects_switch_case_route_named_default(self) -> None:
        result = validate_flow_ir(
            {
                "schemaVersion": "2026-02",
                "flowId": "bot-001",
                "version": "0.1.0",
                "nodes": [
                    {
                        "id": "n1",
                        "type": "switch",
                        "config": {
                            "value": {"kind": "literal", "value": 1},
                            "cases": [{"route": "default", "equals": 1}],
                        },
                        "inputs": ["in"],
                        "outputs": ["default"],
                    }
                ],
                "edges": [],
            }
        )
        assert result.valid is False

    def test_canvas_rejects_node_missing_position(self) -> None:
        result = validate_canvas(
            {
                "schemaVersion": "2026-01",
                "canvasId": "c1",
                "nodes": [{"id": "n1", "type": "chat_input", "data": {}}],
                "edges": [],
            }
        )
        assert result.valid is False


class TestCodegenCollisionRename:
    """Regression test for scripts/codegen.mjs's `renameCollisions` step.

    manifest.schema.json and variables.schema.json each define an unrelated
    `$defs.type` enum $def, which datamodel-code-generator independently
    compiles to `class Type(Enum)` for both — a real name collision when the
    4 per-schema outputs are merged into one models.py (the later one would
    silently shadow the earlier one, corrupting `Runtime.type`'s values at
    runtime). codegen.mjs's rename step keeps manifest's enum as the bare
    `Type` (first-declared) and renames variables' to `VariablesType`. This
    test pins that behavior with real enum-value assertions so a future
    schema edit (or a codegen.mjs refactor) can't silently regress it.
    """

    def test_manifest_type_enum_kept_bare_with_correct_values(self) -> None:
        assert {member.value for member in Type} == {"standalone-python"}
        runtime_manifest = Manifest.model_validate(
            {**VALID_MANIFEST, "runtime": {"type": "standalone-python", "minVersion": "0.1.0"}}
        )
        assert runtime_manifest.runtime.type is Type.standalone_python

    def test_variables_type_enum_renamed_with_correct_values(self) -> None:
        assert {member.value for member in VariablesType} == {
            "secret",
            "string",
            "number",
            "boolean",
            "url",
        }
        declaration = VariableDeclaration.model_validate(
            {"name": "OPENAI_API_KEY", "type": "secret", "description": "API key for OpenAI"}
        )
        assert declaration.type is VariablesType.secret

    def test_manifest_type_and_variables_type_are_distinct_enums(self) -> None:
        # The whole point of the rename: these must NOT be the same class,
        # or one schema's valid values would leak into the other's field.
        assert Type is not VariablesType
        assert "secret" not in {member.value for member in Type}
        assert "standalone-python" not in {member.value for member in VariablesType}
