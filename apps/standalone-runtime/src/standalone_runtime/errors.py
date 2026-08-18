"""Structured validation errors for the standalone bundle loader/CLI."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from dataclasses import field as dataclass_field
from typing import Any


@dataclass(slots=True)
class BundleDiagnostic:
    code: str
    message: str
    field: str | None = None
    path: str | None = None
    details: list[Any] = dataclass_field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        payload = asdict(self)
        return {key: value for key, value in payload.items() if value not in (None, [])}


class BundleLoadError(Exception):
    """Raised when a bundle directory fails fail-closed validation."""

    def __init__(self, diagnostics: list[BundleDiagnostic]) -> None:
        self.diagnostics = diagnostics
        first = diagnostics[0].message if diagnostics else "Bundle validation failed"
        super().__init__(first)

    def to_dict(self) -> dict[str, Any]:
        first = self.diagnostics[0] if self.diagnostics else None
        return {
            "message": first.message if first else "Bundle validation failed",
            **({"field": first.field} if first and first.field else {}),
            "details": [item.to_dict() for item in self.diagnostics],
        }
