# Tasks: Studio MVP

## Phase 1: Contratos y compilador

- [x] 1.1 Crear `packages/flow-schema/src/canvas-compiler.ts` con `compileCanvas`, errores tipados y validación determinista de los seis tipos, puertos, conexiones y `config`.
- [x] 1.2 Exportar el compilador desde `packages/flow-schema/src/index.ts` y alinear sus tipos/registro con `packages/node-definitions`.
- [x] 1.3 Crear `packages/flow-schema/test/canvas-compiler.test.ts` con fixtures del flujo lineal, los seis nodos, puertos inválidos y recompilación idéntica.

## Phase 2: Control plane autoritativo

- [x] 2.1 Actualizar `apps/control-plane-api/src/bot-versions/dto/create-bot-version.dto.ts` para aceptar sólo `canvas` y `flowIr`, sin versión propuesta.
- [x] 2.2 Implementar en `apps/control-plane-api/src/bot-versions/bot-versions.repository.ts` la lectura/bloqueo transaccional del bot y la obtención de la última versión.
- [x] 2.3 Actualizar `apps/control-plane-api/src/bot-versions/bot-versions.service.ts`: asignar el siguiente parche, recompilar el Canvas, comparar el IR normalizado y persistir sólo la compilación del servidor.
- [x] 2.4 Integrar validación de Canvas/FlowIR y contratos de proveedor en `bot-versions.service.ts`; devolver `400` con el nodo ofensivo y revertir la transacción.
- [x] 2.5 Crear una migración bajo `apps/control-plane-api/drizzle/` sólo si la consulta bloqueada requiere el índice `bot_versions(bot_id, created_at)`.
- [x] 2.6 Configurar CORS con `ConfigService` en `apps/control-plane-api/src/main.ts`: allowlist, preflight, `Authorization` y `Content-Type`, fallando sin `CORS_ORIGIN` fuera de desarrollo.
- [x] 2.7 Ajustar `docker-compose.yml` con `NEXT_PUBLIC_CONTROL_PLANE_API_URL` y el origen de Studio coherente con CORS.

## Phase 3: Studio web

- [x] 3.1 Actualizar `apps/studio-web/package.json` con React Flow y dependencias internas del compilador, registro y contratos.
- [x] 3.2 Crear `apps/studio-web/app/lib/control-plane-client.ts` con JWT en memoria, cliente de login/CRUD/versiones/run y limpieza/redirección ante `401`.
- [x] 3.3 Crear `apps/studio-web/app/login/page.tsx` y `app/projects/page.tsx` para autenticación y navegación Proyecto → Bot, respetando errores de aislamiento.
- [x] 3.4 Crear los componentes en `apps/studio-web/app/components/studio/` para paleta, editor React Flow y conexiones sólo entre puertos compatibles.
- [x] 3.5 Crear `apps/studio-web/app/projects/[projectId]/bots/[botId]/page.tsx` para cargar/seleccionar versiones y mantener el Canvas editable.
- [x] 3.6 Conectar el guardado: compilar y validar localmente, enviar Canvas+IR, seleccionar la versión devuelta y conservar cambios/diagnóstico ante fallo.
- [x] 3.7 Añadir playground textual que bloquee Canvas no guardado, llame a `/:version/run` y muestre salida, error o `traceId`.

## Phase 4: Pruebas y verificación

- [x] 4.1 Configurar Vitest y pruebas de cliente/sesión/editor: login, aislamiento, conexión inválida, guardado bloqueado y estado editable tras error.
- [x] 4.2 Añadir pruebas Jest/Supertest del API: payload inválido, contratos de proveedor, tipos desconocidos, IR divergente, CORS permitido y origen no configurado.
- [x] 4.3 Añadir integración PostgreSQL de guardados secuenciales y `Promise.all` concurrente: parches consecutivos, sin colisión ni mutación histórica.
- [x] 4.4 Verificar el flujo UI completo con Testing Library y, si se incorpora, Playwright manual: login, navegación, guardado, selección y playground textual.
