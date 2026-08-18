## ADDED Requirements

### Requirement: Project knowledge bases

Control Plane MUST allow authenticated org members to create, list, get, and
delete knowledge bases scoped to a project they can access. Each knowledge
base MUST record an embedding model and embedding dimensions.

#### Scenario: Create knowledge base

- GIVEN a project in the caller's organization
- WHEN POST `/projects/:projectId/knowledge-bases` with a name
- THEN a knowledge base is created with default embedding model and dims

### Requirement: Document ingest and chunking

Control Plane MUST accept document content (JSON text body and/or multipart
text file) for a knowledge base, chunk it, embed chunks, and persist them
with status transitions `pending` → `ready` or `failed`.

#### Scenario: Ingest plain text

- GIVEN a knowledge base and org vault secret for embeddings
- WHEN a text document is uploaded
- THEN chunks with embeddings are stored and document status is `ready`

### Requirement: Retrieve

Control Plane MUST expose retrieve by query string and `topK` returning chunk
texts ordered by vector similarity for authorized callers.

#### Scenario: Retrieve returns top chunks

- GIVEN indexed chunks for a knowledge base
- WHEN retrieve is called with a query
- THEN up to `topK` chunk contents are returned

### Requirement: rag_retrieve node

The runtime MUST support FlowIR node type `rag_retrieve` that loads
`knowledgeBaseId` and `topK` from config, embeds the query (default
`{{text}}`), retrieves chunks, and sets `variables._ragContext` to the
joined context. When no RAG store is available, execution MUST fail closed
with a clear error (not empty success).

#### Scenario: Hosted retrieve populates context

- GIVEN a ready knowledge base with chunks and valid embedding credentials
- WHEN `rag_retrieve` runs in hosted runtime
- THEN `variables._ragContext` is a non-empty string containing retrieved text
