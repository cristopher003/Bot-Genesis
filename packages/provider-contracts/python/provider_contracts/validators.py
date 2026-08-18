"""jsonschema Draft2020Validator wrappers for the canonical provider-contracts.

Both this file AND ../../src/validators.ts validate against the exact same
``schemas/*.json`` documents — no independently-authored validation logic to
drift between languages (see design.md "Validation Strategy").
"""

from __future__ import annotations

from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any

from jsonschema import Draft202012Validator, FormatChecker
from jsonschema.exceptions import ValidationError

from .schemas import (
    load_http_tool_provider_schema,
    load_llm_provider_schema,
    load_stt_provider_schema,
    load_tts_provider_schema,
)

# This package's schemas use the "format": "uri" keyword (llm-provider's
# baseUrl, http-tool-provider's url) — jsonschema does NOT enforce "format"
# by default, it must be opted in via a FormatChecker, AND "uri" specifically
# requires the `jsonschema[format]` extra (rfc3987) to be installed or the
# checker silently treats every string as conforming (see pyproject.toml's
# dependency comment). The TS side gets "uri" enforcement for free via
# ajv-formats (see ../../src/validators.ts); flow-schema's schemas never used
# "format", so this requirement didn't surface in Batch 1. Shared
# module-level instance, reused by every validator below.
_FORMAT_CHECKER = FormatChecker()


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
def _llm_provider_validator() -> Draft202012Validator:
    schema = load_llm_provider_schema()
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema, format_checker=_FORMAT_CHECKER)


@lru_cache(maxsize=1)
def _stt_provider_validator() -> Draft202012Validator:
    schema = load_stt_provider_schema()
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema, format_checker=_FORMAT_CHECKER)


@lru_cache(maxsize=1)
def _tts_provider_validator() -> Draft202012Validator:
    schema = load_tts_provider_schema()
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema, format_checker=_FORMAT_CHECKER)


@lru_cache(maxsize=1)
def _http_tool_provider_validator() -> Draft202012Validator:
    schema = load_http_tool_provider_schema()
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema, format_checker=_FORMAT_CHECKER)


def validate_llm_provider_config(instance: Any) -> ValidationResult:
    return _validate(_llm_provider_validator(), instance)


def validate_stt_provider_config(instance: Any) -> ValidationResult:
    return _validate(_stt_provider_validator(), instance)


def validate_tts_provider_config(instance: Any) -> ValidationResult:
    return _validate(_tts_provider_validator(), instance)


def validate_http_tool_provider_config(instance: Any) -> ValidationResult:
    return _validate(_http_tool_provider_validator(), instance)
