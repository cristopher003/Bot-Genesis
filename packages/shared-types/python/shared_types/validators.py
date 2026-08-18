"""jsonschema Draft2020Validator wrappers for the cross-boundary
shared-types contracts (run-request / run-result).

Both this file AND ../../src/validators.ts validate against the exact same
``schemas/*.json`` documents — no independently-authored validation logic to
drift between languages (see design.md "Validation Strategy").
"""

from __future__ import annotations

from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any

from jsonschema import Draft202012Validator
from jsonschema.exceptions import ValidationError

from .schemas import load_run_request_schema, load_run_result_schema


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
def _run_request_validator() -> Draft202012Validator:
    schema = load_run_request_schema()
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema)


@lru_cache(maxsize=1)
def _run_result_validator() -> Draft202012Validator:
    schema = load_run_result_schema()
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema)


def validate_run_request(instance: Any) -> ValidationResult:
    return _validate(_run_request_validator(), instance)


def validate_run_result(instance: Any) -> ValidationResult:
    return _validate(_run_result_validator(), instance)
