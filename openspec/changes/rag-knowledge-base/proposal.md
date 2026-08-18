# Proposal: rag-knowledge-base

## Intent

Permitir crear y usar bases de conocimiento (RAG) **dentro de Bot Genesis**:
subir documentos, indexar con embeddings + pgvector, y recuperar contexto
en flujos vía nodo `rag_retrieve` → `llm`.

## Scope

### In

- Knowledge Bases por **proyecto** (CRUD)
- Ingest texto / `.txt` / `.md` (PDF simple si cabe sin deps pesadas)
- Chunk + embed (`text-embedding-3-small`, 1536) + pgvector
- API retrieve + nodo core `rag_retrieve` → `variables._ragContext`
- Studio: gestión KB + form del nodo
- Hosted draft/run (runtime lee misma Postgres)
- Docs + tests + roadmap

### Out

- Re-rankers, multi-KB avanzada, OCR pesado
- Snapshot KB en export standalone (slice 2; MVP fail-closed claro)
- Memoria semántica multi-sesión / ReAct agents

## Approach

Índice en Postgres (pgvector ya en compose). Ingest en Control Plane con
secret vault (`OPENAI_API_KEY`). Runtime hosted consulta `kb_chunks` por
`knowledgeBaseId`. Standalone sin índice → error estructurado.

## Rollback

Drop tablas KB; quitar nodo de registry/executors; UI KB.

## Success Criteria

- [x] Crear KB, subir doc texto, chunks `ready`
- [x] `rag_retrieve` + `llm` usa `_ragContext` en playground
- [x] Tenancy: no leer KB de otra org
- [x] Standalone sin snapshot falla con mensaje claro
- [x] Roadmap/manual actualizados
