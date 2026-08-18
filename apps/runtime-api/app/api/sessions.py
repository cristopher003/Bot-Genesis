"""GET /sessions/waiting — list HITL waiting sessions for a scope."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.sessions import get_session_store

router = APIRouter(tags=["sessions"])


@router.get("/sessions/waiting")
def list_waiting_sessions(
    scopeKey: str = Query(..., min_length=1, description="Session store scope key"),
) -> dict:
    store = get_session_store()
    if store is None:
        raise HTTPException(status_code=503, detail="session store unavailable")
    items = store.list_waiting(scopeKey)
    return {"items": [item.to_wire() for item in items]}
