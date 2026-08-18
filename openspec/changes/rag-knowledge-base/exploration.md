# Exploration: rag-knowledge-base

## Exploration: rag-knowledge-base

### Current State

No RAG/KB in product. Compose ya usa `pgvector/pgvector:pg17` y CP +
runtime-api comparten `DATABASE_URL`. LLM OpenAI-compatible + vault org
existen. Multipart solo en import ZIP. Memoria semántica estaba aplazada;
el usuario pide RAG nativo (crear KB en Genesis).

### Affected Areas

- Drizzle: `knowledge_bases`, `kb_documents`, `kb_chunks` + migration
- Nest `knowledge-bases` module (CRUD, ingest, retrieve)
- Core node `rag_retrieve` (definitions, validators, executor)
- Studio: UI KB + config nodo
- Docs/roadmap

### Approaches

1. **KB en CP + pgvector + rag_retrieve lee misma DB en runtime** — Med
2. Solo http_tool a backend externo — no cumple “crear en Genesis”
3. Plugin firmado + índice externo — DX peor, índice fuera

### Recommendation

**Approach 1.** Embedding model fijo por KB (`text-embedding-3-small`,
1536). Ingest en CP. Hosted retrieve vía Postgres compartido. Standalone
MVP: error claro (snapshot en slice 2).

### Risks

Dims/modelo; costo embeddings; PDF parsing; tenancy; tamaño chunks.

### Ready for Proposal

Yes.
