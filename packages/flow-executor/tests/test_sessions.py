"""Tests for multi-turn session helpers and SqliteSessionStore."""

from __future__ import annotations

from pathlib import Path

import pytest
from flow_executor.sessions import (
    SessionVariablesTooLargeError,
    SqliteSessionStore,
    merge_session_variables,
    should_end_session,
)


def test_merge_request_wins_over_stored() -> None:
    merged = merge_session_variables({"step": "menu", "keep": 1}, {"step": "area"})
    assert merged == {"step": "area", "keep": 1}


def test_should_end_session_only_on_boolean_true() -> None:
    assert should_end_session({"_endSession": True}) is True
    assert should_end_session({"_endSession": "true"}) is False
    assert should_end_session({"_endSession": False}) is False
    assert should_end_session({}) is False


def test_should_await_external_only_on_boolean_true() -> None:
    from flow_executor.sessions import should_await_external

    assert should_await_external({"_awaitExternal": True}) is True
    assert should_await_external({"_awaitExternal": "true"}) is False
    assert should_await_external({"_awaitExternal": False}) is False


def test_sqlite_round_trip_and_scope_isolation(tmp_path: Path) -> None:
    store = SqliteSessionStore(tmp_path / "sessions.sqlite3")
    store.save("bot-a", "s1", {"step": "menu"}, ttl_seconds=3600)
    store.save("bot-b", "s1", {"step": "other"}, ttl_seconds=3600)

    assert store.load("bot-a", "s1") == {"step": "menu"}
    assert store.load("bot-b", "s1") == {"step": "other"}

    store.delete("bot-a", "s1")
    store.delete("bot-a", "s1")  # idempotent
    assert store.load("bot-a", "s1") is None
    assert store.load("bot-b", "s1") == {"step": "other"}


def test_sqlite_expired_rows_are_misses(tmp_path: Path, monkeypatch) -> None:
    store = SqliteSessionStore(tmp_path / "sessions.sqlite3")
    store.save("bot-a", "s1", {"step": "menu"}, ttl_seconds=60)

    import flow_executor.sessions as sessions_mod

    real_time = sessions_mod.time.time
    monkeypatch.setattr(sessions_mod.time, "time", lambda: real_time() + 120)
    assert store.load("bot-a", "s1") is None


def test_sqlite_idle_timeout_expires_before_ttl(tmp_path: Path, monkeypatch) -> None:
    store = SqliteSessionStore(tmp_path / "sessions.sqlite3")
    store.save("bot-a", "s1", {"step": "menu"}, ttl_seconds=3600)

    import flow_executor.sessions as sessions_mod

    real_time = sessions_mod.time.time
    monkeypatch.setattr(sessions_mod.time, "time", lambda: real_time() + 200)
    assert store.load("bot-a", "s1", idle_timeout_seconds=60) is None


def test_save_rejects_oversized_variables(tmp_path: Path) -> None:
    store = SqliteSessionStore(tmp_path / "sessions.sqlite3")
    with pytest.raises(SessionVariablesTooLargeError):
        store.save(
            "bot-a",
            "s1",
            {"blob": "x" * 5000},
            ttl_seconds=3600,
            max_variables_bytes=1024,
        )


def test_list_waiting_filters_and_omits_expired(tmp_path: Path, monkeypatch) -> None:
    store = SqliteSessionStore(tmp_path / "sessions.sqlite3")
    store.save(
        "bot-a:0.0.0",
        "wait-1",
        {
            "_awaitExternal": True,
            "_awaitReason": "human_review",
            "_awaitToken": "tok-1",
            "_awaitNodeId": "n1",
        },
        ttl_seconds=3600,
    )
    store.save(
        "bot-a:0.0.0",
        "active-1",
        {"step": "menu", "_awaitExternal": False},
        ttl_seconds=3600,
    )
    store.save(
        "bot-a:0.0.0",
        "string-flag",
        {"_awaitExternal": "true", "_awaitReason": "x", "_awaitToken": "y"},
        ttl_seconds=3600,
    )
    store.save(
        "other",
        "wait-other",
        {"_awaitExternal": True, "_awaitReason": "other", "_awaitToken": "z"},
        ttl_seconds=3600,
    )

    items = store.list_waiting("bot-a:0.0.0")
    assert len(items) == 1
    assert items[0].session_id == "wait-1"
    assert items[0].reason == "human_review"
    assert items[0].token == "tok-1"
    assert items[0].node_id == "n1"
    wire = items[0].to_wire()
    assert wire["sessionId"] == "wait-1"
    assert "variables" not in wire

    store.save(
        "bot-a:0.0.0",
        "expired-wait",
        {"_awaitExternal": True, "_awaitReason": "gone", "_awaitToken": "t"},
        ttl_seconds=60,
    )
    import flow_executor.sessions as sessions_mod

    real_time = sessions_mod.time.time
    monkeypatch.setattr(sessions_mod.time, "time", lambda: real_time() + 120)
    assert all(item.session_id != "expired-wait" for item in store.list_waiting("bot-a:0.0.0"))
