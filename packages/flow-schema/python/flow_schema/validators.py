"""jsonschema Draft2020Validator wrappers for the canonical flow-schema contracts.

Both this file AND ../../src/validators.ts validate against the exact same
``schemas/*.json`` documents — no independently-authored validation logic to
drift between languages (see design.md "Validation Strategy").

Usage pattern (gate-validation on boundary ingress, per design.md):

    result = validate_flow_ir(raw_dict)
    if not result.valid:
        raise ValueError(result.errors)
    flow_ir = FlowIr.model_validate(result.data)  # ergonomic Pydantic parse
"""

from __future__ import annotations

from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any

from jsonschema import Draft202012Validator
from jsonschema.exceptions import ValidationError

from .schemas import (
    load_canvas_schema,
    load_flow_ir_schema,
    load_manifest_schema,
    load_variables_schema,
)


@dataclass
class ValidationResult:
    valid: bool
    data: dict[str, Any] | None
    errors: list[str] = field(default_factory=list)


def _validate(validator: Draft202012Validator, instance: Any) -> ValidationResult:
    errors = sorted(validator.iter_errors(instance), key=lambda e: list(e.path))
    if not errors:
        return ValidationResult(valid=True, data=instance, errors=[])
    return ValidationResult(
        valid=False,
        data=None,
        errors=[_format_error(e) for e in errors],
    )


def _format_error(error: ValidationError) -> str:
    location = "/".join(str(p) for p in error.path) or "<root>"
    return f"{location}: {error.message}"


@lru_cache(maxsize=1)
def _canvas_validator() -> Draft202012Validator:
    schema = load_canvas_schema()
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema)


@lru_cache(maxsize=1)
def _flow_ir_validator() -> Draft202012Validator:
    schema = load_flow_ir_schema()
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema)


@lru_cache(maxsize=1)
def _manifest_validator() -> Draft202012Validator:
    schema = load_manifest_schema()
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema)


@lru_cache(maxsize=1)
def _variables_validator() -> Draft202012Validator:
    schema = load_variables_schema()
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema)


def validate_canvas(instance: Any) -> ValidationResult:
    return _validate(_canvas_validator(), instance)


def validate_flow_ir(instance: Any) -> ValidationResult:
    return _validate(_flow_ir_validator(), instance)


def validate_manifest(instance: Any) -> ValidationResult:
    return _validate(_manifest_validator(), instance)


def validate_variables(instance: Any) -> ValidationResult:
    return _validate(_variables_validator(), instance)
