# Proposal: export-import-bundle

## Intent

Permitir mover una BotVersion entre Studio, Control Plane y un entorno autónomo mediante un bundle editable y seguro. Existen esquemas y runtime standalone, pero no empaquetado, importación ni cargador.

## Scope

### In Scope
- Bundle directorio/archivo con `canvas.json`, `flow.ir.json`, `manifest.json` y `variables.schema.json`.
- `manifest` derivado de BotVersion/nodos/proveedores; `requiredEnv` solo contiene nombres. Rechazar secretos, credenciales y archivos no permitidos.
- API CP autenticada y aislada por organización: exportar e importar un bundle como nueva BotVersion, sin mutar historial.
- Acciones Studio para descargar/importar y mostrar errores de validación.
- `standalone-runtime`: carga/valida bundle, comprueba variables requeridas; CLI para validar/ejecutar.
- Ejemplo Docker y prueba round-trip Canvas → bundle → importación.

### Out of Scope
- Cifrado, firma, registro remoto, importación masiva o secretos incluidos.
- Nuevos nodos, migración de esquemas, editar BotVersion o cambiar el motor.

## Capabilities

### New Capabilities
- `export-import-bundle`: formato, validación, empaquetado, importación, cargador/CLI y ejemplo Docker del bundle.

### Modified Capabilities
- `control-plane-crud`: rutas de exportación e importación conservando JWT, aislamiento organizacional y versiones inmutables.
- `studio-web`: acciones de exportar/importar y diagnóstico de bundles.
- `studio-version-save`: la importación crea una nueva instantánea dual validada.

## Approach

Crear `@bot-genesis/export-import` como única biblioteca, compartida por CP y standalone. Reutiliza validadores/esquemas existentes; el CP recompila Canvas y exige equivalencia con FlowIR antes de persistir. El runtime solo recibe bundle y entorno, nunca CP ni base de datos.

## Affected Areas

| Área | Impacto | Descripción |
|---|---|---|
| `packages/export-import` | New | Contratos, generador, lector y validación |
| `apps/control-plane-api/src/bot-versions` | Modified | Endpoints export/import y autorización |
| `apps/studio-web/app` | Modified | Acciones y carga de archivo |
| `apps/standalone-runtime` | Modified | Loader, CLI y validación de entorno |
| `packages/flow-schema/schemas` | Modified | Validadores/exportaciones si falta API pública |
| `examples/exported-bot`, `docker-compose.bundle.yml` | New | Ejecución Docker demostrable |

## Risks

| Riesgo | Mitigación |
|---|---|
| Canvas/FlowIR divergen | Validar, recompilar Canvas y comparar antes de importar |
| Filtración de secretos | Lista permitida y pruebas negativas |
| Incompatibilidad futura | `schemaVersion` obligatorio y rechazo explícito de versiones no soportadas |

## Rollback Plan

Revertir rutas, acciones y paquete; no hay migraciones ni cambios a versiones existentes. Retirar el ejemplo Docker si fuera necesario.

## Dependencies

`@bot-genesis/flow-schema`, `@bot-genesis/provider-contracts`, `@bot-genesis/shared-types`, runtime MVP y Docker Compose.

## Success Criteria

- [x] Exportar una versión produce los cuatro JSON válidos, editables y sin valores secretos.
- [x] Importar crea una versión org-aislada; bundles divergentes o con secretos no persisten.
- [x] Studio exporta/importa con diagnósticos accionables.
- [x] CLI y Docker ejecutan el ejemplo; el round-trip conserva Canvas y FlowIR estructuralmente.
