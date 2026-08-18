"""pytest smoke test — runtime-api's real /health endpoint (task 8.6)."""

from __future__ import annotations

from app.main import app
from fastapi.testclient import TestClient


def test_health_endpoint_returns_ok_and_real_schema_version() -> None:
    client = TestClient(app)
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["service"] == "@bot-genesis/runtime-api"
    assert body["schema_version"] == "2026-01"
