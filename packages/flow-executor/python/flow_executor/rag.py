"""RAG retrieve helpers — hosted Postgres/pgvector knowledge bases."""

from __future__ import annotations

import os
from typing import Any

from .adapters._shared import DEFAULT_OPENAI_KEY_ENV_VAR, resolve_secret
from .errors import ConfigValidationError, NodeExecutionError

RAG_CONTEXT_KEY = "_ragContext"
DEFAULT_EMBEDDING_MODEL = "text-embedding-3-small"
DEFAULT_TOP_K = 4


def _to_psycopg_dsn(url: str) -> str:
    if url.startswith("postgres://"):
        return "postgresql://" + url[len("postgres://") :]
    return url


def format_vector_literal(values: list[float]) -> str:
    return "[" + ",".join(str(float(v)) for v in values) + "]"


async def embed_query(
    text: str,
    *,
    model: str = DEFAULT_EMBEDDING_MODEL,
    api_key_env_var: str = DEFAULT_OPENAI_KEY_ENV_VAR,
    base_url: str | None = None,
) -> list[float]:
    from openai import AsyncOpenAI

    api_key = resolve_secret(api_key_env_var)
    client_kwargs: dict[str, Any] = {"api_key": api_key}
    if base_url:
        client_kwargs["base_url"] = base_url
    client = AsyncOpenAI(**client_kwargs)
    response = await client.embeddings.create(model=model, input=text)
    vector = list(response.data[0].embedding)
    if not vector:
        raise NodeExecutionError(
            node_id="rag",
            message="embeddings provider returned empty vector",
            retryable=True,
        )
    return vector


def retrieve_chunks(
    *,
    knowledge_base_id: str,
    query_embedding: list[float],
    top_k: int,
    database_url: str | None = None,
) -> list[str]:
    """Query kb_chunks by cosine distance. Requires DATABASE_URL + psycopg."""
    try:
        import psycopg
    except ImportError as exc:  # pragma: no cover
        raise ConfigValidationError(
            "rag_retrieve requires psycopg (hosted runtime with DATABASE_URL)"
        ) from exc

    url = (database_url or os.environ.get("DATABASE_URL") or "").strip()
    if not url:
        raise ConfigValidationError(
            "rag_retrieve requires DATABASE_URL (hosted knowledge base). "
            "Standalone snapshot export is not available in this MVP."
        )

    literal = format_vector_literal(query_embedding)
    dsn = _to_psycopg_dsn(url)
    with psycopg.connect(dsn) as conn:
        rows = conn.execute(
            """
            SELECT content
            FROM kb_chunks
            WHERE knowledge_base_id = %s::uuid
            ORDER BY embedding <=> %s::vector
            LIMIT %s
            """,
            (knowledge_base_id, literal, top_k),
        ).fetchall()
    return [str(row[0]) for row in rows if row and row[0]]


def join_context(chunks: list[str]) -> str:
    return "\n\n---\n\n".join(chunk.strip() for chunk in chunks if chunk.strip())
