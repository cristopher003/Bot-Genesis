# Tasks: Export/import bundle

## Phase 1: Contratos y núcleo

- [x] 1.1 Definir en `packages/export-import/src/index.ts` los contratos de los cuatro documentos, diagnósticos estructurados y la API pública del codec.
- [x] 1.2 Crear `packages/export-import/src/derive-manifest.ts` para derivar determinísticamente manifest y variables desde FlowIR, `node-definitions` y `provider-contracts`; emitir sólo nombres/metadatos.
- [x] 1.3 Crear `packages/export-import/src/bundle.ts` con serialización canónica de directorio/ZIP y política que acepte exclusivamente los cuatro JSON.
- [x] 1.4 Implementar en `packages/export-import/src/bundle.ts` validación fail-closed: esquemas, `schemaVersion`, traversal, symlinks, duplicados, binarios, tamaños, ficheros desconocidos y secretos.
- [x] 1.5 Crear `packages/export-import/test/bundle.test.ts` para derivación ordenada, serialización y rechazo de cada vector inseguro, incluido valor secreto.

## Phase 2: Control Plane

- [x] 2.1 Añadir en `apps/control-plane-api/src/bot-versions/bot-versions.service.ts` la exportación con búsqueda org-scoped y construcción/validación del ZIP.
- [x] 2.2 Implementar allí la importación: parsear, validar, recompilar Canvas, comparar FlowIR normalizado y sólo entonces invocar `createNextPatch`.
- [x] 2.3 Exponer en `apps/control-plane-api/src/bot-versions/bot-versions.controller.ts` `GET .../:version/export` y `POST .../import` multipart `bundle`, con respuestas 404/400/201 del contrato.
- [x] 2.4 Ampliar `apps/control-plane-api/src/bot-versions/*.spec.ts` con auth, ocultación cross-org, diagnóstico 400, nueva versión inmutable y cero persistencia ante fallo.

## Phase 3: Studio

- [x] 3.1 Añadir a `apps/studio-web/app/lib/control-plane-client.ts` descarga binaria y subida multipart, sin fijar `Content-Type` cuando use `FormData`.
- [x] 3.2 Actualizar `apps/studio-web/app/projects/[projectId]/bots/[botId]/page.tsx` con exportación de la versión persistida seleccionada.
- [x] 3.3 Añadir en esa página selector de archivo/importación; tras 201 seleccionar la nueva versión y, tras 400, conservar la selección y mostrar `field/details`.

## Phase 4: Standalone y ejemplo

- [x] 4.1 Crear `apps/standalone-runtime/src/standalone_runtime/loader.py` para cargar los cuatro archivos, validar esquemas/entorno y producir errores estructurados.
- [x] 4.2 Crear `apps/standalone-runtime/src/standalone_runtime/cli.py` con `validate <bundle-dir>` y `run <bundle-dir> --input <json>` sin CP ni base de datos.
- [x] 4.3 Registrar `bot-genesis-run` en `apps/standalone-runtime/pyproject.toml` y crear `apps/standalone-runtime/Dockerfile`.
- [x] 4.4 Crear el fixture válido y sin secretos en `examples/exported-bot/`, incluido `.env.example` limitado a nombres.
- [x] 4.5 Crear `docker-compose.bundle.yml` para ejecutar el runtime standalone aislado del `docker-compose.yml` de plataforma.

## Phase 5: Verificación integral

- [x] 5.1 Añadir pruebas pytest del loader/CLI: bundle válido, esquema no soportado y variable requerida ausente o vacía.
- [x] 5.2 Añadir flujo E2E de Studio para descarga, importación correcta y diagnósticos sin falsa creación.
- [x] 5.3 Ejecutar round-trip Canvas → export → import → export y comparar Canvas canónico, FlowIR normalizado y ausencia de valores secretos.
- [x] 5.4 Ejecutar el smoke test de `docker-compose.bundle.yml` contra `examples/exported-bot/` y documentar el comando/veredicto.

### Smoke test 5.4 (veredicto)

```bash
docker compose -f docker-compose.bundle.yml build
docker compose -f docker-compose.bundle.yml run --rm standalone-runtime validate /bundle
docker compose -f docker-compose.bundle.yml run --rm standalone-runtime run /bundle --input /bundle/input.json
```

**PASS** (2026-07-31): `validate` → `{"ok": true}`; `run` → `status: success` con `output.text = "hola desde el bundle demo"`. Stack de plataforma en 5433/3000/3001/8000 no se detuvo.
