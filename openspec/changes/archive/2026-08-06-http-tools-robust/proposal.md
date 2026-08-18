# Proposal: http-tools-robust

## Intent

Endurecer `http_tool` para backends comerciales reales: reintentos
configurables ante errores transitorios y política de error que permita
continuar el flujo (ramificar con `switch`/`if_else`) en vez de tumbar
toda la ejecución.

Capacidad **horizontal** (CRM, pedidos, Talent Room, soporte).

## Scope

### In Scope

- `retry` opcional en `HttpToolProviderConfig` (maxRetries, backoffMs, retryOnStatuses)
- `errorPolicy.onNonSuccess`: `fail` (default) | `continue`
- En `continue`: persiste `_httpStatus`, `_httpOk`, opcionalmente body/mappings; no lanza
- `successStatuses` opcional (default 2xx)
- Studio: campos básicos en el form HTTP
- Tests con MockTransport

### Out of Scope

- OAuth dinámico / mTLS / GraphQL
- Paginación automática multi-request
- Cambiar la política global de retry del compilador LangGraph
- Verticales de dominio

## Success Criteria

- [x] 503 con `retry.maxRetries: 2` reintenta y luego ok o fail
- [x] 404 con `onNonSuccess: continue` deja `_httpOk=false` y el flujo sigue
- [x] Suites provider-contracts + flow-executor verdes
