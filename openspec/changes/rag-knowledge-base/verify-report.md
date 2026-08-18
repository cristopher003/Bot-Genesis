# Verify report: rag-knowledge-base

**Fecha:** 2026-08-07  
**Resultado:** PASS (MVP hosted; standalone snapshot = slice 2)

## Evidencia

| Ítem | Resultado |
|------|-----------|
| `pytest packages/flow-executor/tests/test_rag.py` | 2 passed |
| `@bot-genesis/node-definitions` tests | 8 passed |
| CP `chunking.spec` + `node-config-validation` | 19 passed |
| Migration `0004_knowledge_bases.sql` | presente (pgvector) |
| Studio proyecto | UI crear KB + indexar texto |
| Nodo `rag_retrieve` | palette + form + executor |

## Criterios

- [x] Crear KB + ingest texto (API/UI)
- [x] Nodo `rag_retrieve` → `_ragContext`
- [x] Tenancy vía project/org EXISTS
- [x] Standalone sin DB falla con mensaje claro
- [x] Roadmap/manual

## Notas

- Requiere secret org `OPENAI_API_KEY` y Postgres con extensión `vector`.
- Compose ya usa `pgvector/pgvector:pg17`.
- Export snapshot KB a standalone: fuera de este MVP.
