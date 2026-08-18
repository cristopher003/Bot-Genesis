# Proposal: deterministic-http-tools

## Intent

Formalizar el nodo `http_tool` para que la misma entrada, configuración y entorno produzcan
la misma solicitud HTTP normalizada y extracciones reproducibles. La beta exige contratos
explícitos de plantillas, política de red, límites, errores fail-closed y redacción de
secretos — sin depender del orden accidental de resolución ni de red real en CI.

## Scope

### In Scope
- Semántica determinista de plantillas `{{…}}` en `url`, `headers` y `body` (texto y JSON).
- Extracción de respuesta mediante paths dotted/indexed no ejecutables y `responseMappings`.
- Política de red explícita: SSRF, DNS, redirects, `maxResponseBytes`, `timeoutMs`.
- Autenticación declarativa por nombre de variable (`auth`, `authEnvVar`); nunca valores embebidos.
- Modos de salida (`replaceText`, `preserveText`, `storeBody`) y compatibilidad de bundles.
- Validación en CP al persistir y en runtime al ejecutar; pruebas con transporte fake.

### Out of Scope
- OAuth dinámico, mTLS, certificados cliente, GraphQL o WebSockets.
- Retry por nodo distinto de la política global del flujo.
- Nuevos tipos de nodo HTTP; cambios de canal o despliegue standalone.
- Llamadas reales a Internet en CI; VCR/cassettes de producción.

## Capabilities

### New Capabilities
- `deterministic-http-tools`: contrato ejecutable del nodo `http_tool` y su cliente HTTP.

### Modified Capabilities
- `provider-adapters`: comportamiento HTTP tool, redacción y transporte inyectable.
- `flow-execution`: ejecutor `http_tool`, scope de plantillas y mapeo de errores.
- `export-import-bundle`: derivación de `requiredEnv` y compatibilidad de revisión de config.

## Approach

Reutilizar `packages/flow-executor/python/flow_executor/templating.py` como fuente única de
resolución de placeholders y `extract_response_path` para mappings. El cliente `httpx` aplica
validación de destino antes de conectar, normaliza la solicitud en memoria para fixtures de
determinismo y mapea fallos a `ExecutionResult(status="error")`. CP valida
`HttpToolProviderConfig` con `@bot-genesis/provider-contracts` en persistencia y en draft run.

## Affected Areas

| Módulo | Cambio |
|---|---|
| `packages/provider-contracts` | schema `http-tool-provider` 2026-01 (documentar semántica) |
| `packages/flow-executor` | `templating.py`, `http_client.py`, nodo `http_tool` |
| `apps/control-plane-api` | validación en persistencia y draft run |
| `packages/export-import` | derivación de env vars de auth HTTP |
| `packages/flow-executor/tests` | fixtures fake transport, casos negativos SSRF |

## Risks

- Plantillas ambiguas pueden variar entre hosted y standalone: una sola implementación compartida.
- SSRF mal configurado expone metadata: bloqueo por defecto; `allowPrivateNetwork` sólo dev.
- Respuestas grandes agotan memoria: `maxResponseBytes` obligatorio con default conservador.

## Rollback Plan

Revertir la revisión de schema/config si se introdujera una nueva; deshabilitar validación
estricta adicional y continuar ejecutando configs 2026-01 previas en modo lectura. Bundles ya
exportados MUST seguir cargando sin reescritura.

## Dependencies

- `state-and-branching` (scope de `variables.*` en plantillas) completado o en lectura compatible.
- Runtime MVP, org-secrets overlay y export-import bundle existentes.

## Success Criteria

- [ ] Misma config + scope produce la misma solicitud normalizada en fixture determinista.
- [ ] Destinos bloqueados, redirects excesivos y respuestas oversized fallan fail-closed.
- [ ] Secretos resueltos no aparecen en logs, spans ni `RunResult`.
- [ ] Bundles con `http_tool` exportan/importan sin valores secretos.
- [ ] Suites pytest/Vitest y lint/typecheck/build verdes sin red real.
