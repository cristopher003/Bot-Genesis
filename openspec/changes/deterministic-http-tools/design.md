# Design: deterministic-http-tools

## Technical Approach

El nodo `http_tool` construye una solicitud a partir de `HttpToolProviderConfig` y un scope
canónico `{ input, text, variables, … }`. La resolución de plantillas MUST NOT evaluar
expresiones ni código. Tras resolver `url`, `headers` y `body`, el cliente valida destino
(esquema, host, DNS, metadata), aplica auth por nombre de env var/overlay y ejecuta con
límites de tiempo, redirects y bytes. La respuesta se parsea como JSON cuando procede;
`responseMappings` escribe variables; `outputMode` controla `current_text`.

## Architecture Decisions

| Decisión | Elección | Razón |
|---|---|---|
| Templating | `templating.py` compartido | Paridad hosted/standalone |
| Paths de respuesta | dotted/indexed allowlisted | Sin JSONPath ni eval |
| Red | SSRF deny-by-default + DNS async | Fail-closed en beta |
| Redirects | `followRedirects: false` default | Evita saltos no declarados |
| Errores HTTP | status no-2xx → error de nodo | No raise al caller |
| Tests | `httpx.MockTransport` | CI sin red real |

## Data Flow

```mermaid
sequenceDiagram
  participant E as http_tool executor
  participant T as templating
  participant C as HttpxToolClient
  participant H as httpx transport
  E->>T: build scope from FlowState
  T->>E: resolved url/headers/body
  E->>C: call(config, normalized request)
  C->>C: validate destination / auth
  C->>H: HTTP request
  H-->>C: response bytes
  C-->>E: HttpToolResponse
  E->>E: mappings + outputMode
  E-->>E: patch variables / text
```

## Interfaces

Scope de plantillas (Python):

```python
build_template_scope(input_text=..., current_text=..., variables=...)
resolve_template(str) -> str
resolve_json_template(Any) -> Any
extract_response_path(body, path) -> Any
```

Normalización determinista para fixtures: ordenar headers por clave, serializar JSON body con
`separators=(",", ":")`, método en mayúsculas.

Auth resolution order: `config.auth` (bearer | api-key-header) → legacy `authEnvVar` →
`resolve_secret(name)` (overlay ∪ process env).

## Modules and Files

| File | Acción |
|---|---|
| `packages/flow-executor/python/flow_executor/templating.py` | Mantener/ampliar pruebas |
| `packages/flow-executor/python/flow_executor/adapters/http_client.py` | Política red + normalización |
| `packages/flow-executor/python/flow_executor/nodes/http_tool.py` | Scope, mappings, outputMode |
| `packages/provider-contracts/schemas/http-tool-provider.schema.json` | Documentar semántica 2026-01 |
| `packages/flow-executor/tests/test_http_tool*.py` | Fixtures deterministas y negativos |
| `apps/control-plane-api/.../node-config-validation.ts` | Validación HttpTool al persistir |

## Rollout and Rollback

Fase 1: pruebas y documentación de semántica sobre schema 2026-01 existente. Fase 2: endurecer
validación SSRF/redirects si faltan escenarios. Rollback: relajar validadores nuevos sin
eliminar soporte de lectura de configs previas.

## Testing Strategy

| Capa | Qué | Cómo |
|---|---|---|
| Unit | templating, extract path, header order | pytest puro |
| Unit | SSRF, redirects, max bytes | MockTransport |
| Integration | nodo en flujo lineal | fake transport + executor |
| Negative | secretos en logs/spans | assert redaction |
| Bundle | export/import http_tool | Vitest export-import |
