"""flow_executor.nodes.rag_retrieve — fill variables._ragContext from a KB."""

from __future__ import annotations

from copy import deepcopy
from typing import TYPE_CHECKING, Any

from flow_schema import FlowNode

from ..errors import ConfigValidationError, MissingSecretError, NodeExecutionError
from ..rag import (
    DEFAULT_EMBEDDING_MODEL,
    DEFAULT_TOP_K,
    RAG_CONTEXT_KEY,
    embed_query,
    join_context,
    retrieve_chunks,
)
from ..state import FlowState
from ..templating import build_template_scope, resolve_template

if TYPE_CHECKING:
    from ..compiler import ExecutionContext


async def execute_rag_retrieve(
    *, node: FlowNode, state: FlowState, ctx: ExecutionContext
) -> dict[str, Any]:
    del ctx
    config = node.config if isinstance(node.config, dict) else {}
    kb_id = config.get("knowledgeBaseId")
    if not isinstance(kb_id, str) or not kb_id.strip():
        raise ConfigValidationError(
            f"node {node.id!r}: rag_retrieve.config.knowledgeBaseId must be a non-empty string"
        )

    top_k_raw = config.get("topK", DEFAULT_TOP_K)
    try:
        top_k = int(top_k_raw)
    except (TypeError, ValueError) as exc:
        raise ConfigValidationError(
            f"node {node.id!r}: rag_retrieve.config.topK must be an integer"
        ) from exc
    if top_k < 1 or top_k > 20:
        raise ConfigValidationError(
            f"node {node.id!r}: rag_retrieve.config.topK must be between 1 and 20"
        )

    query_template = config.get("queryTemplate", "{{text}}")
    if not isinstance(query_template, str) or not query_template:
        raise ConfigValidationError(
            f"node {node.id!r}: rag_retrieve.config.queryTemplate must be a non-empty string"
        )

    model = config.get("embeddingModel", DEFAULT_EMBEDDING_MODEL)
    if not isinstance(model, str) or not model:
        raise ConfigValidationError(
            f"node {node.id!r}: rag_retrieve.config.embeddingModel must be a non-empty string"
        )

    api_key_env = config.get("apiKeyEnvVar", "OPENAI_API_KEY")
    if not isinstance(api_key_env, str) or not api_key_env:
        raise ConfigValidationError(
            f"node {node.id!r}: rag_retrieve.config.apiKeyEnvVar must be a non-empty string"
        )

    base_url = config.get("baseUrl")
    if base_url is not None and (not isinstance(base_url, str) or not base_url):
        raise ConfigValidationError(
            f"node {node.id!r}: rag_retrieve.config.baseUrl must be a non-empty string when set"
        )

    scope = build_template_scope(
        input_text=state["input_text"],
        current_text=state["current_text"],
        variables=state["variables"],
    )
    query = resolve_template(query_template, scope, where=f"node:{node.id}.queryTemplate").strip()
    if not query:
        raise ConfigValidationError(f"node {node.id!r}: rag_retrieve query resolved empty")

    try:
        vector = await embed_query(
            query,
            model=model,
            api_key_env_var=api_key_env,
            base_url=base_url if isinstance(base_url, str) else None,
        )
        chunks = retrieve_chunks(
            knowledge_base_id=kb_id.strip(),
            query_embedding=vector,
            top_k=top_k,
        )
    except MissingSecretError:
        raise
    except ConfigValidationError:
        raise
    except NodeExecutionError:
        raise
    except Exception as exc:  # noqa: BLE001 — map provider/DB failures
        raise NodeExecutionError(
            node_id=node.id,
            message=f"rag_retrieve failed: {exc}",
            retryable=True,
        ) from exc

    context = join_context(chunks)
    variables = deepcopy(dict(state["variables"]))
    variables[RAG_CONTEXT_KEY] = context
    return {"variables": variables}
