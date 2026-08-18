# Tasks: studio-node-properties

## Phase 1: CSS layout

- [x] 1.1 En `apps/studio-web/app/globals.css`, pasar el layout del Studio a grid de 4 columnas (paleta | lienzo | propiedades | playground) y estilos `.node-properties` con tokens dark existentes.
- [x] 1.2 Añadir dependencia `@bot-genesis/provider-contracts` en `apps/studio-web/package.json` (workspace) para el Server Action.

## Phase 2: UI panel

- [x] 2.1 Crear `apps/studio-web/app/components/studio/NodePropertiesPanel.tsx` con Props `{ node, selectionCount, onChangeData }`: empty state (0 selección), guía si `selectionCount > 1`, y shell del inspector para un solo nodo.
- [x] 2.2 En `StudioEditor.tsx`, montar el aside de propiedades entre lienzo y playground; pasar nodo seleccionado desde `selectedNodeIds` y `selectionCount`.
- [x] 2.3 En `StudioEditor.tsx`, implementar `updateNodeData(nodeId, data)` que parchee `canvas.nodes[].data`, marque dirty y omita claves opcionales en blanco.
- [x] 2.4 En `addNode` de `StudioEditor.tsx`, seed `{ schemaVersion: "2026-01" }` solo para `llm`/`stt`/`tts`/`http_tool` (sin inventar provider/model/voice).

## Phase 3: Forms

- [x] 3.1 En `NodePropertiesPanel.tsx`, form tipado ES para `llm`: required `schemaVersion`, `provider`, `model`; opcionales `systemPrompt`, `temperature`, `apiKeyEnvVar` (+ resto si cabe); `onChangeData` → `node.data`.
- [x] 3.2 Forms tipados ES para `stt` (required `schemaVersion`, `provider`) y `tts` (required `schemaVersion`, `provider`, `model`, `voice`) con opcionales del design.
- [x] 3.3 Form tipado ES para `http_tool`: required `schemaVersion`, `method`, `url`; opc. `timeoutMs`, `authEnvVar`; headers/body como textarea JSON opcional con error de parse en español.
- [x] 3.4 Para `chat_input`/`chat_output`, panel sin formulario de proveedor (mensaje informativo; `data` vacío OK). Campos `apiKeyEnvVar`/`authEnvVar` solo como nombre de env (ADR-0009).

## Phase 4: Validation / save gate

- [x] 4.1 Crear `apps/studio-web/app/lib/validate-provider-nodes.ts` (`"use server"`): mapear tipo → `validate*ProviderConfig` con payload `{ schemaVersion: canvas.schemaVersion, ...node.data }`; saltar chat I/O; devolver primera `Violation | null`.
- [x] 4.2 En `page.tsx` del bot, llamar `validateProviderNodeConfigs(canvas)` antes de `compileCanvas`/`saveVersion`; si falla, alert ES con `nodeId`/`nodeType` y no guardar.
- [x] 4.3 Verificar que save OK sigue: compile → `controlPlane.saveVersion` → seleccionar versión y limpiar dirty.

## Phase 5: Tests

- [x] 5.1 Extender `apps/studio-web/test/studio-editor.test.tsx`: seleccionar LLM, editar required, assert `node.data`; defaults `schemaVersion` al add; chat I/O sin form proveedor.
- [x] 5.2 Extender `apps/studio-web/test/studio-flow.test.tsx`: save bloqueado con LLM `data: {}` (sin `saveVersion`); save OK con LLM válido llama `saveVersion` y FlowIR `config` refleja data.
