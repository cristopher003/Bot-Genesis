"""Await external → status waiting + resume via /run variables."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from standalone_runtime.execution import run_bundle
from standalone_runtime.loader import load_bundle

CANVAS = {
  "schemaVersion": "2026-02",
  "canvasId": "await-demo",
  "nodes": [
    {
      "id": "in",
      "type": "chat_input",
      "position": {
        "x": 0,
        "y": 0
      },
      "data": {}
    },
    {
      "id": "gate",
      "type": "if_else",
      "position": {
        "x": 120,
        "y": 0
      },
      "data": {
        "condition": {
          "op": "exists",
          "operand": {
            "kind": "reference",
            "ref": {
              "source": "variables",
              "path": "externalResult"
            }
          }
        }
      }
    },
    {
      "id": "resume_msg",
      "type": "text_response",
      "position": {
        "x": 280,
        "y": -40
      },
      "data": {
        "template": "Resuelto: {{variables.externalResult}}"
      }
    },
    {
      "id": "await",
      "type": "await_external",
      "position": {
        "x": 280,
        "y": 40
      },
      "data": {
        "reason": "human_review",
        "message": "Esperando agente…"
      }
    },
    {
      "id": "out_wait",
      "type": "chat_output",
      "position": {
        "x": 440,
        "y": 40
      },
      "data": {}
    },
    {
      "id": "out_done",
      "type": "chat_output",
      "position": {
        "x": 440,
        "y": -40
      },
      "data": {}
    }
  ],
  "edges": [
    {
      "id": "e1",
      "source": "in",
      "target": "gate",
      "sourceHandle": "text",
      "targetHandle": "in"
    },
    {
      "id": "e2",
      "source": "gate",
      "target": "await",
      "sourceHandle": "false",
      "targetHandle": "in"
    },
    {
      "id": "e3",
      "source": "gate",
      "target": "resume_msg",
      "sourceHandle": "true",
      "targetHandle": "text"
    },
    {
      "id": "e4",
      "source": "await",
      "target": "out_wait",
      "sourceHandle": "out",
      "targetHandle": "response"
    },
    {
      "id": "e5",
      "source": "resume_msg",
      "target": "out_done",
      "sourceHandle": "text",
      "targetHandle": "response"
    }
  ]
}

FLOW_IR = {
  "schemaVersion": "2026-02",
  "flowId": "await-demo",
  "version": "0.0.1",
  "nodes": [
    {
      "id": "await",
      "type": "await_external",
      "config": {
        "reason": "human_review",
        "message": "Esperando agente…"
      },
      "inputs": [
        "in"
      ],
      "outputs": [
        "out"
      ]
    },
    {
      "id": "gate",
      "type": "if_else",
      "config": {
        "condition": {
          "op": "exists",
          "operand": {
            "kind": "reference",
            "ref": {
              "source": "variables",
              "path": "externalResult"
            }
          }
        }
      },
      "inputs": [
        "in"
      ],
      "outputs": [
        "true",
        "false"
      ]
    },
    {
      "id": "in",
      "type": "chat_input",
      "config": {},
      "inputs": [],
      "outputs": [
        "text"
      ]
    },
    {
      "id": "out_done",
      "type": "chat_output",
      "config": {},
      "inputs": [
        "response"
      ],
      "outputs": []
    },
    {
      "id": "out_wait",
      "type": "chat_output",
      "config": {},
      "inputs": [
        "response"
      ],
      "outputs": []
    },
    {
      "id": "resume_msg",
      "type": "text_response",
      "config": {
        "template": "Resuelto: {{variables.externalResult}}"
      },
      "inputs": [
        "text"
      ],
      "outputs": [
        "text"
      ]
    }
  ],
  "edges": [
    {
      "from": {
        "node": "in",
        "port": "text"
      },
      "to": {
        "node": "gate",
        "port": "in"
      }
    },
    {
      "from": {
        "node": "gate",
        "port": "false"
      },
      "to": {
        "node": "await",
        "port": "in"
      }
    },
    {
      "from": {
        "node": "gate",
        "port": "true"
      },
      "to": {
        "node": "resume_msg",
        "port": "text"
      }
    },
    {
      "from": {
        "node": "await",
        "port": "out"
      },
      "to": {
        "node": "out_wait",
        "port": "response"
      }
    },
    {
      "from": {
        "node": "resume_msg",
        "port": "text"
      },
      "to": {
        "node": "out_done",
        "port": "response"
      }
    }
  ]
}

MANIFEST = {
    "botId": "await-demo",
    "name": "Await demo",
    "version": "0.0.1",
    "schemaVersion": "2026-01",
    "runtime": {"type": "standalone-python", "minVersion": "0.1.0"},
    "capabilities": ["chat"],
    "providers": {},
    "requiredEnv": [],
    "channels": ["api"],
    "session": {"enabled": True, "ttlSeconds": 3600},
}

VARIABLES = {"schemaVersion": "2026-01", "required": []}


def _write_bundle(directory: Path) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "canvas.json").write_text(json.dumps(CANVAS), encoding="utf-8")
    (directory / "flow.ir.json").write_text(json.dumps(FLOW_IR), encoding="utf-8")
    (directory / "manifest.json").write_text(json.dumps(MANIFEST), encoding="utf-8")
    (directory / "variables.schema.json").write_text(json.dumps(VARIABLES), encoding="utf-8")


def _status(result) -> str:
    return getattr(result.status, "value", result.status)


def test_await_then_resume(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SESSION_STATE_DIR", str(tmp_path / "state"))
    bundle_dir = tmp_path / "bundle"
    _write_bundle(bundle_dir)
    bundle = load_bundle(bundle_dir)
    sid = "sess-await-1"

    first = run_bundle(bundle, input_text="necesito humano", session_id=sid)
    assert _status(first) == "waiting", first.error
    assert first.awaitExternal is not None
    assert first.awaitExternal.reason == "human_review"
    assert (first.output.text if first.output else None) == "Esperando agente…"
    assert first.variables is not None
    assert first.variables.get("_awaitExternal") is True

    second = run_bundle(
        bundle,
        input_text="ack",
        session_id=sid,
        variables={"_awaitExternal": False, "externalResult": "aprobado"},
    )
    assert _status(second) == "success", second.error
    assert (second.output.text if second.output else None) == "Resuelto: aprobado"
    assert second.variables is not None
    assert second.variables.get("externalResult") == "aprobado"


def test_list_waiting_after_await(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from fastapi.testclient import TestClient
    from standalone_runtime.server import create_app

    monkeypatch.setenv("SESSION_STATE_DIR", str(tmp_path / "state"))
    bundle_dir = tmp_path / "bundle"
    _write_bundle(bundle_dir)
    run_bundle(load_bundle(bundle_dir), input_text="ayuda", session_id="sess-q-1")

    app = create_app(bundle_dir)
    with TestClient(app) as client:
        response = client.get("/sessions/waiting")
        assert response.status_code == 200
        items = response.json()["items"]
        assert len(items) == 1
        assert items[0]["sessionId"] == "sess-q-1"
        assert items[0]["reason"] == "human_review"
        assert "variables" not in items[0]
