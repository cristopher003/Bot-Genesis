# Tasks: deterministic-http-tools

## Phase 1: Contracts and fixtures
- [ ] 1.1 Documentar semántica 2026-01 en schema y crear fixtures válidos/inválidos en `packages/flow-executor/tests/fixtures/http-tool/`.
- [ ] 1.2 Añadir pruebas de normalización determinista (url, headers ordenados, body JSON).
- [ ] 1.3 Specs delta: `deterministic-http-tools`, `provider-adapters`, `flow-execution`, `export-import-bundle`.

## Phase 2: Templating and extraction
- [ ] 2.1 Cubrir `resolve_template`, `resolve_json_template` y `extract_response_path` con casos borde (paths inseguros, índices fuera de rango).
- [ ] 2.2 Implementar/verificar `responseMappings` y modos `outputMode` en el ejecutor.
- [ ] 2.3 Pruebas de variables anidadas y legacy top-level en scope.

## Phase 3: Network policy and client
- [ ] 3.1 Verificar bloqueo SSRF (metadata, loopback, DNS a IP privada) y escape hatch `allowPrivateNetwork`.
- [ ] 3.2 Verificar `timeoutMs`, `maxResponseBytes`, `followRedirects`/`maxRedirects`.
- [ ] 3.3 Mapear errores de transporte y HTTP no-2xx a `ExecutionResult(status="error")`.

## Phase 4: Secrets and validation
- [ ] 4.1 Verificar auth bearer/api-key-header y redacción en logs/spans/resultado.
- [ ] 4.2 Endurecer validación CP en persistencia y draft run para configs inválidas.
- [ ] 4.3 Verificar derivación de `requiredEnv` en export para nombres auth.

## Phase 5: Integrated quality and rollback
- [ ] 5.1 Ejecutar flujo `chat_input → http_tool → chat_output` con MockTransport en hosted y standalone.
- [ ] 5.2 Ejecutar lint, typecheck, tests y build de `openspec/config.yaml`.
- [ ] 5.3 Verificar rollback: configs 2026-01 previas siguen ejecutándose.
- [ ] 5.4 Crear `verify-report.md` con matriz de escenarios.
