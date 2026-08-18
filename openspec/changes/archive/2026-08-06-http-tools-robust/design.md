# Design: http-tools-robust

## Approach

Extender `http-tool-provider.schema.json` (additive). El executor:

1. Resuelve URL/headers/body/auth (igual que hoy).
2. Bucle local: hasta `1 + retry.maxRetries` intentos.
3. Reintenta solo si status ∈ `retryOnStatuses` o error de transporte retryable.
4. Tras agotar: si status no es “éxito” según `successStatuses` (default 2xx):
   - `fail` → `HttpToolError` (comportamiento actual)
   - `continue` → patch de variables `_httpStatus` / `_httpOk` / `_httpError` y return sin raise

Backoff: `backoffMs * attempt` (lineal, acotado).

## Compatibility

Configs sin `retry`/`errorPolicy` se comportan igual que hoy.
