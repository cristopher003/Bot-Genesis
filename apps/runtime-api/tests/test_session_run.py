"""Hosted /run multi-turn session hydrate/persist (in-memory store)."""

from __future__ import annotations

from typing import Any

from fastapi.testclient import TestClient
from flow_executor.sessions import should_end_session

from app.api.run import RunService, get_run_service
from app.main import app


class MemorySessionStore:
    def __init__(self) -> None:
        self._data: dict[tuple[str, str], dict[str, Any]] = {}

    def load(self, scope_key: str, session_id: str) -> dict[str, Any] | None:
        return self._data.get((scope_key, session_id))

    def save(
        self,
        scope_key: str,
        session_id: str,
        variables: dict[str, Any],
        *,
        ttl_seconds: int,
    ) -> None:
        self._data[(scope_key, session_id)] = dict(variables)

    def delete(self, scope_key: str, session_id: str) -> None:
        self._data.pop((scope_key, session_id), None)


FLOW = {
    "schemaVersion": "2026-02",
    "flowId": "sess-demo",
    "version": "0.0.0",
    "nodes": [
        {"id": "input", "type": "chat_input", "config": {}, "inputs": [], "outputs": ["text"]},
        {
            "id": "router",
            "type": "switch",
            "config": {
                "value": {"kind": "reference", "ref": {"source": "variables", "path": "step"}},
                "cases": [{"route": "active", "equals": "active"}],
            },
            "inputs": ["in"],
            "outputs": ["default", "active"],
        },
        {
            "id": "set_active",
            "type": "set_variable",
            "config": {"name": "step", "value": {"kind": "literal", "value": "active"}},
            "inputs": ["in"],
            "outputs": ["out"],
        },
        {
            "id": "set_end",
            "type": "set_variable",
            "config": {"name": "_endSession", "value": {"kind": "literal", "value": True}},
            "inputs": ["in"],
            "outputs": ["out"],
        },
        {"id": "out1", "type": "chat_output", "config": {}, "inputs": ["response"], "outputs": []},
        {"id": "out2", "type": "chat_output", "config": {}, "inputs": ["response"], "outputs": []},
    ],
    "edges": [
        {"from": {"node": "input", "port": "text"}, "to": {"node": "router", "port": "in"}},
        {"from": {"node": "router", "port": "default"}, "to": {"node": "set_active", "port": "in"}},
        {"from": {"node": "set_active", "port": "out"}, "to": {"node": "out1", "port": "response"}},
        {"from": {"node": "router", "port": "active"}, "to": {"node": "set_end", "port": "in"}},
        {"from": {"node": "set_end", "port": "out"}, "to": {"node": "out2", "port": "response"}},
    ],
}


def _payload(text: str, session_id: str) -> dict:
    return {
        "schemaVersion": "2026-01",
        "flowId": "sess-demo",
        "version": "0.0.0",
        "sessionId": session_id,
        "input": {"text": text},
        "flowIr": FLOW,
    }


def test_two_turns_then_end_clears_store() -> None:
    store = MemorySessionStore()
    service = RunService(session_store=store)
    app.dependency_overrides[get_run_service] = lambda: service
    try:
        client = TestClient(app)
        r1 = client.post("/run", json=_payload("hola", "s1"))
        assert r1.status_code == 200
        body1 = r1.json()
        assert body1["status"] == "success"
        assert body1["variables"]["step"] == "active"

        r2 = client.post("/run", json=_payload("otra", "s1"))
        assert r2.status_code == 200
        body2 = r2.json()
        assert body2["status"] == "success"
        assert body2["variables"]["_endSession"] is True
        assert should_end_session(body2["variables"])
        assert store.load("sess-demo:0.0.0", "s1") is None
    finally:
        app.dependency_overrides.clear()


def test_without_session_id_does_not_require_store() -> None:
    client = TestClient(app)
    payload = _payload("hola", "ignored")
    del payload["sessionId"]
    response = client.post("/run", json=payload)
    assert response.status_code == 200
    assert response.json()["status"] == "success"
