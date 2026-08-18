"""GET /health — real endpoint (not decorative). Proves this app's uv
workspace path dependency on flow_schema resolves end-to-end by returning
the real SCHEMA_VERSION const, mirroring apps/control-plane-api's
equivalent Nest HealthController/HealthService.
"""

from __future__ import annotations

from fastapi import APIRouter
from flow_schema import SCHEMA_VERSION
from pydantic import BaseModel

router = APIRouter(tags=["health"])


class HealthReport(BaseModel):
    status: str
    service: str
    schema_version: str


@router.get("/health", response_model=HealthReport)
def get_health() -> HealthReport:
    return HealthReport(
        status="ok",
        service="@bot-genesis/runtime-api",
        schema_version=SCHEMA_VERSION,
    )
