"""Standalone export observability: OTEL env resolution, /ready, /run logs."""

from __future__ import annotations

import json
import logging
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from standalone_runtime.observability import resolve_otlp_endpoint, resolve_service_name
from standalone_runtime.server import create_app

REPO_ROOT = Path(__file__).resolve().parents[3]
EXAMPLE_BUNDLE = REPO_ROOT / "examples" / "exported-bot"


def test_resolve_otlp_endpoint_from_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OTEL_EXPORTER_OTLP_ENDPOINT", "http://collector:4318/")
    assert resolve_otlp_endpoint() == "http://collector:4318"


def test_resolve_service_name_default_and_override(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("OTEL_SERVICE_NAME", raising=False)
    assert resolve_service_name() == "standalone-runtime"
    monkeypatch.setenv("OTEL_SERVICE_NAME", "my-bot")
    assert resolve_service_name() == "my-bot"


@pytest.fixture()
def obs_client() -> Iterator[TestClient]:
    exporter = InMemorySpanExporter()
    app = create_app(EXAMPLE_BUNDLE, trace_exporter=exporter)
    with TestClient(app) as test_client:
        test_client.app.state.span_exporter = exporter  # type: ignore[attr-defined]
        yield test_client


def test_run_emits_structured_log_with_trace_id(
    obs_client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    with caplog.at_level(logging.INFO, logger="standalone_runtime"):
        response = obs_client.post(
            "/run",
            json={
                "schemaVersion": "2026-01",
                "flowId": "exported-bot-demo",
                "version": "0.1.0",
                "sessionId": "sess-obs-1",
                "input": {"text": "hola"},
            },
        )
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "success"
    assert body.get("traceId")
    assert len(body["traceId"]) == 32

    http_logs = [
        json.loads(record.message)
        for record in caplog.records
        if record.name == "standalone_runtime" and record.message.startswith("{")
    ]
    run_logs = [item for item in http_logs if item.get("event") == "http.run"]
    assert run_logs, caplog.text
    assert run_logs[-1]["status"] == "success"
    assert run_logs[-1]["session_id"] == "sess-obs-1"
    assert run_logs[-1]["trace_id"] == body["traceId"]
    assert isinstance(run_logs[-1]["duration_ms"], (int, float))
