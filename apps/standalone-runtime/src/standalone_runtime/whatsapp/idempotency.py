"""SQLite-backed idempotency store for inbound WhatsApp `message.id`s.

design.md's original sketch allowed an in-memory TTL store for beta; the
beta rollout plan tightened this to durable SQLite so a process restart (or
horizontal replica) does not replay Meta's automatic webhook retries into a
second `run_bundle()` execution. A single small file, not a service, keeps
the standalone runtime's "no database" export-first posture (ADR-0002)
intact — see `router.py`'s `_state_db_path` for where that file lives.
"""

from __future__ import annotations

import sqlite3
import time
from pathlib import Path

DEFAULT_IDEMPOTENCY_DB_FILENAME = ".whatsapp_idempotency.sqlite3"
DEFAULT_TTL_SECONDS = 24 * 60 * 60  # 24h retention window for duplicate detection (tasks.md 3.2)


class IdempotencyStore:
    """De-duplicates WhatsApp `message.id`s using a small SQLite table.

    Opens a short-lived connection per call instead of holding one open for
    the process lifetime — beta message volume does not warrant a
    connection pool, and this sidesteps any single-thread-affinity concerns
    from FastAPI's threaded route handlers sharing one instance.
    """

    def __init__(self, db_path: Path, ttl_seconds: int = DEFAULT_TTL_SECONDS) -> None:
        self._db_path = db_path
        self._ttl_seconds = ttl_seconds
        self._db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        # `timeout` makes a writer wait (rather than immediately raise
        # `sqlite3.OperationalError: database is locked`) for up to 5s if
        # another connection briefly holds the write lock.
        return sqlite3.connect(self._db_path, timeout=5)

    def _init_schema(self) -> None:
        conn = self._connect()
        try:
            with conn:
                conn.execute(
                    "CREATE TABLE IF NOT EXISTS processed_messages ("
                    "message_id TEXT PRIMARY KEY, "
                    "received_at INTEGER NOT NULL"
                    ")"
                )
        finally:
            conn.close()

    def mark_processed(self, message_id: str, *, now: float | None = None) -> bool:
        """Atomically records `message_id` as seen.

        Returns True the first time a given id is seen within the retention
        window — the caller MUST process it. Returns False on any
        subsequent duplicate — the caller MUST skip re-processing but still
        ACK 200 (spec: "Duplicate deliveries MUST ACK HTTP 200 without
        re-executing the flow").
        """
        current_time = int(now if now is not None else time.time())
        conn = self._connect()
        try:
            with conn:
                # Opportunistic TTL purge on every write — beta scale does
                # not warrant a separate background sweep/cron.
                conn.execute(
                    "DELETE FROM processed_messages WHERE received_at < ?",
                    (current_time - self._ttl_seconds,),
                )
                cursor = conn.execute(
                    "INSERT OR IGNORE INTO processed_messages "
                    "(message_id, received_at) VALUES (?, ?)",
                    (message_id, current_time),
                )
                return cursor.rowcount == 1
        finally:
            conn.close()
