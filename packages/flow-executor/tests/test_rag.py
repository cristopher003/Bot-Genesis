"""Unit tests for RAG helpers (no live DB/embeddings)."""

from __future__ import annotations

import pytest
from flow_executor.errors import ConfigValidationError
from flow_executor.rag import join_context, retrieve_chunks


def test_join_context_skips_blank() -> None:
    assert join_context(["a", "  ", "b"]) == "a\n\n---\n\nb"


def test_retrieve_requires_database_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DATABASE_URL", raising=False)
    with pytest.raises(ConfigValidationError, match="DATABASE_URL"):
        retrieve_chunks(
            knowledge_base_id="00000000-0000-0000-0000-000000000001",
            query_embedding=[0.1, 0.2],
            top_k=3,
            database_url="",
        )
