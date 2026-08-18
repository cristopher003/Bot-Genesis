"""pytest — standalone_runtime.whatsapp.idempotency: SQLite-backed message dedup.

whatsapp-channel beta plan: idempotency MUST be durable (SQLite), not only
in-memory, so a process restart does not replay Meta's webhook retries into
a second `run_bundle()` execution.
"""

from __future__ import annotations

from pathlib import Path

from standalone_runtime.whatsapp.idempotency import (
    DEFAULT_IDEMPOTENCY_DB_FILENAME,
    IdempotencyStore,
)


def test_first_seen_message_id_is_marked_for_processing(tmp_path: Path) -> None:
    store = IdempotencyStore(tmp_path / DEFAULT_IDEMPOTENCY_DB_FILENAME)
    assert store.mark_processed("wamid.ONE") is True


def test_duplicate_message_id_is_rejected(tmp_path: Path) -> None:
    store = IdempotencyStore(tmp_path / DEFAULT_IDEMPOTENCY_DB_FILENAME)
    assert store.mark_processed("wamid.ONE") is True
    assert store.mark_processed("wamid.ONE") is False
    assert store.mark_processed("wamid.ONE") is False


def test_distinct_message_ids_are_independent(tmp_path: Path) -> None:
    store = IdempotencyStore(tmp_path / DEFAULT_IDEMPOTENCY_DB_FILENAME)
    assert store.mark_processed("wamid.ONE") is True
    assert store.mark_processed("wamid.TWO") is True
    assert store.mark_processed("wamid.ONE") is False


def test_persists_across_new_store_instances_pointing_at_the_same_file(tmp_path: Path) -> None:
    db_path = tmp_path / DEFAULT_IDEMPOTENCY_DB_FILENAME
    IdempotencyStore(db_path).mark_processed("wamid.ONE")

    reopened = IdempotencyStore(db_path)
    assert reopened.mark_processed("wamid.ONE") is False


def test_creates_parent_directories_when_missing(tmp_path: Path) -> None:
    db_path = tmp_path / "nested" / "state" / DEFAULT_IDEMPOTENCY_DB_FILENAME
    store = IdempotencyStore(db_path)
    assert db_path.parent.is_dir()
    assert store.mark_processed("wamid.ONE") is True


def test_entries_older_than_the_ttl_are_purged_and_id_can_be_reprocessed(tmp_path: Path) -> None:
    store = IdempotencyStore(tmp_path / DEFAULT_IDEMPOTENCY_DB_FILENAME, ttl_seconds=60)
    assert store.mark_processed("wamid.ONE", now=1_000) is True
    # Still within the retention window: duplicate rejected.
    assert store.mark_processed("wamid.ONE", now=1_030) is False
    # Past the retention window: purged, so the same id is treated as new.
    assert store.mark_processed("wamid.ONE", now=1_100) is True
