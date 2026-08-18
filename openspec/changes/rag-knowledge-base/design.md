# Design: rag-knowledge-base

## Technical Approach

Project-scoped knowledge bases in CP Postgres with pgvector. Ingest embeds
chunks in CP. Hosted `rag_retrieve` queries the same DB from runtime-api.
Standalone MVP fails closed until snapshot export (future slice).

## Architecture Decisions

### Decision: Shared Postgres for hosted retrieve

**Choice**: runtime-api uses `DATABASE_URL` (already shared in compose) to
query `kb_chunks` by `knowledge_base_id`.
**Alternatives**: S2S hop CP `/retrieve`; pre-inject context in CP.
**Rationale**: No new auth hop; pgvector image already in compose.

### Decision: KB scoped to project

**Choice**: `knowledge_bases.project_id` → org via projects.
**Rationale**: Matches bots tenancy; bots in a project share KBs.

### Decision: Fixed embedding model per KB (MVP)

**Choice**: `text-embedding-3-small`, dimensions 1536, stored on KB row.
**Rationale**: Avoid mixed dims; reindex if model changes later.

### Decision: Standalone fail-closed in MVP

**Choice**: `rag_retrieve` errors with clear non-retryable message when
no RAG store is available (no `DATABASE_URL` / empty KB tables).
**Rationale**: Export snapshot is slice 2; don't fake empty context.

### Decision: Context variable `_ragContext`

**Choice**: Concatenated top-k chunk texts into `variables._ragContext`.
**Rationale**: Works with existing `llm` prompt templates
`{{variables._ragContext}}`.

## Data model

```
knowledge_bases(id, project_id, name, embedding_model, embedding_dims, created_at, updated_at)
kb_documents(id, knowledge_base_id, filename, mime_type, status, byte_size, error, created_at)
kb_chunks(id, document_id, knowledge_base_id, ordinal, content, embedding vector(1536), created_at)
```

## Sequence (hosted)

```
Studio upload → CP ingest (chunk+embed) → kb_chunks
Playground run → runtime rag_retrieve → SELECT … ORDER BY embedding <=> query
             → variables._ragContext → llm
```

## File Changes

| Area | Paths |
|------|--------|
| Migration | `drizzle/0004_knowledge_bases.sql` |
| Schema | `database/schema/knowledge-bases.ts` |
| Nest | `src/knowledge-bases/*` |
| Node | `node-definitions`, `rag_retrieve.py`, validators |
| Studio | client + KB UI + node form |
| Docs | manual, roadmap #19 |

## Test Plan

- CP unit: create KB, ingest text, retrieve topK, cross-org 404
- Executor: mock store / integration with temp vectors
- Studio: client calls for KB CRUD
