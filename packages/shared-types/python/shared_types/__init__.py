"""shared_types — the SMALLEST dual-language contract package.

Only ships the cross-boundary contracts (RunRequest/RunResult for the
`/run` endpoint, PRD Épica 5) that genuinely cross the Node<->Python
boundary — see ../../src/index.ts for the equivalent TypeScript surface,
which additionally re-exports TS-only pagination helpers this Python
package has no equivalent for (no Python consumer).

Consumers: apps/runtime-api, apps/standalone-runtime (uv workspace path dep).
"""

from __future__ import annotations

from .generated.models import RunRequest, RunResult
from .schemas import SCHEMA_VERSION
from .validators import ValidationResult, validate_run_request, validate_run_result

__all__ = [
    "SCHEMA_VERSION",
    "RunRequest",
    "RunResult",
    "ValidationResult",
    "validate_run_request",
    "validate_run_result",
]
