"""pytest suite for shared_types: gate validators + Pydantic parse
round-trip for the cross-boundary RunRequest/RunResult contracts, mirroring
the Vitest suite in ../test/validators.test.ts.
"""

from __future__ import annotations

from shared_types import (
    SCHEMA_VERSION,
    RunRequest,
    RunResult,
    validate_run_request,
    validate_run_result,
)

VALID_RUN_REQUEST = {
    "schemaVersion": "2026-01",
    "flowId": "bot-001",
    "version": "0.1.0",
    "input": {"text": "hola"},
}


def test_schema_version_const() -> None:
    assert SCHEMA_VERSION == "2026-01"


class TestRunRequest:
    def test_accepts_valid_request(self) -> None:
        result = validate_run_request(VALID_RUN_REQUEST)
        assert result.valid is True
        assert result.errors == []

    def test_pydantic_round_trip(self) -> None:
        gate = validate_run_request(VALID_RUN_REQUEST)
        assert gate.valid is True
        run_request = RunRequest.model_validate(gate.data)
        assert run_request.flowId == "bot-001"
        assert run_request.input.text == "hola"

    def test_rejects_missing_input(self) -> None:
        broken = {k: v for k, v in VALID_RUN_REQUEST.items() if k != "input"}
        result = validate_run_request(broken)
        assert result.valid is False
        assert any("input" in e for e in result.errors)

    def test_rejects_additional_properties(self) -> None:
        result = validate_run_request({**VALID_RUN_REQUEST, "unexpected": True})
        assert result.valid is False

    def test_flowir_less_request_round_trips_with_flowir_none(self) -> None:
        # Backward-compat proof required by design.md §9/proposal.md: flowIr
        # is OPTIONAL and additive, so a request built before this change
        # (no flowIr field at all) must still validate AND parse cleanly,
        # yielding flowIr is None rather than raising or requiring the key.
        gate = validate_run_request(VALID_RUN_REQUEST)
        assert gate.valid is True
        run_request = RunRequest.model_validate(gate.data)
        assert run_request.flowIr is None

    def test_accepts_request_with_flowir(self) -> None:
        flow_ir = {"flowId": "bot-001", "nodes": [], "edges": []}
        with_flow_ir = {**VALID_RUN_REQUEST, "flowIr": flow_ir}
        gate = validate_run_request(with_flow_ir)
        assert gate.valid is True
        run_request = RunRequest.model_validate(gate.data)
        assert run_request.flowIr == {"flowId": "bot-001", "nodes": [], "edges": []}


class TestNoAudioFieldOnRunRequest:
    """specs/run-endpoint "No Audio Field on RunRequest" (Out-of-Scope
    Boundary) — tasks.md 10.3/11.9: the out-of-scope boundary (no audio
    transport over HTTP, proposal.md's Out of Scope) is enforced at the
    SCHEMA level, not by convention. Introspects the generated Pydantic
    model directly (the TS counterpart — a compile-time type-level
    assertion, since interfaces have no runtime shape — lives in
    ../test/validators.test.ts, right next to this file's mirror tests).
    """

    def test_input_model_has_exactly_the_text_field_no_audio_field(self) -> None:
        # RunRequest.input's annotation IS the generated `Input` Pydantic
        # model class (Input.model_fields is real introspection, not a
        # guess about the shape).
        input_model = RunRequest.model_fields["input"].annotation
        field_names = set(input_model.model_fields.keys())
        assert field_names == {"text", "attachments"}
        assert not any("audio" in name.lower() for name in field_names)

    def test_run_request_top_level_has_no_audio_related_field(self) -> None:
        field_names = set(RunRequest.model_fields.keys())
        assert not any("audio" in name.lower() for name in field_names)

    def test_rejects_a_request_whose_input_carries_an_audio_field(self) -> None:
        # additionalProperties: false on `input` means an audio field is a
        # schema-level rejection, not merely "ignored" — the boundary is a
        # wall, not a convention.
        broken = {
            **VALID_RUN_REQUEST,
            "input": {"text": "hola", "audio": "base64-not-a-real-field"},
        }
        result = validate_run_request(broken)
        assert result.valid is False


class TestRunResult:
    def test_accepts_valid_success_result(self) -> None:
        result = validate_run_result(
            {
                "schemaVersion": "2026-01",
                "sessionId": "sess-1",
                "status": "success",
                "output": {"text": "hola de vuelta"},
                "traceId": "abc123",
            }
        )
        assert result.valid is True

    def test_pydantic_round_trip(self) -> None:
        gate = validate_run_result(
            {"schemaVersion": "2026-01", "sessionId": "sess-1", "status": "error", "error": "x"}
        )
        assert gate.valid is True
        run_result = RunResult.model_validate(gate.data)
        assert run_result.status.value == "error"

    def test_accepts_waiting_result(self) -> None:
        result = validate_run_result(
            {
                "schemaVersion": "2026-01",
                "sessionId": "sess-1",
                "status": "waiting",
                "output": {"text": "Espera…"},
                "awaitExternal": {"token": "tok-1", "reason": "human_review"},
            }
        )
        assert result.valid is True

    def test_rejects_invalid_status_enum(self) -> None:
        result = validate_run_result(
            {"schemaVersion": "2026-01", "sessionId": "sess-1", "status": "pending"}
        )
        assert result.valid is False
