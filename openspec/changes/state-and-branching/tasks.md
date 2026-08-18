# Tasks: state-and-branching

> **Alcance beta:** sólo `set_variable`, `if_else` y `switch`. **`delay` y `merge` están
> OUT OF SCOPE** para la beta estable — no implementar ni registrar en Studio/export hasta un
> change o extensión post-beta explícita.

## Phase 1: Contracts
- [ ] 1.1 Definir AST allowlisted, códigos de diagnóstico y fixtures válidos/inválidos en `packages/flow-schema/test/fixtures/state-and-branching/`.
- [ ] 1.2 Versionar schemas Canvas/FlowIR con estado y rutas explícitas (sin barrier merge en beta).
- [ ] 1.3 Añadir pruebas TS/Python de schema y lectura sin conversión de la revisión previa.

## Phase 2: Compiler and definitions
- [ ] 2.1 Implementar evaluación portable y rechazo de paths/operadores no permitidos.
- [ ] 2.2 Compilar rutas explícitas; rechazar fan-out, join implícito, ciclos y escrituras ambiguas.
- [ ] 2.3 Registrar `if_else`, `switch` y `set_variable` con pruebas de puertos (no `delay`/`merge` en beta).

## Phase 3: Runtime
- [ ] 3.1 Añadir estado, patches y reducers deterministas en `flow-executor`.
- [ ] 3.2 Implementar ejecutores y conditional edges para `if_else` y `switch`.
- [ ] 3.3 ~~Implementar barrier idempotente y delay asíncrono~~ **Pospuesto post-beta.**

## Phase 4: Studio and bundles
- [ ] 4.1 Añadir palette, inspector y handles dinámicos para los tres nodos beta.
- [ ] 4.2 Mostrar diagnósticos y bloquear persistencia inválida sin autocorrección.
- [ ] 4.3 Leer revisión previa y exportar/importar la nueva sin migración automática.

## Phase 5: Integrated quality and rollback
- [ ] 5.1 Ejecutar fixtures end-to-end en runtime hosted y standalone y comparar resultados.
- [ ] 5.2 Ejecutar lint, typecheck, tests y build definidos en `openspec/config.yaml`.
- [ ] 5.3 Verificar que deshabilitar la revisión nueva conserva lectura/ejecución previa.
- [ ] 5.4 Crear `verify-report.md` con matriz de escenarios.

## Post-beta (no bloqueante para cierre beta)
- [ ] P.1 Diseñar e implementar `delay` con suspensión acotada por ruta.
- [ ] P.2 Diseñar e implementar `merge` con barrier `all` e idempotencia.
