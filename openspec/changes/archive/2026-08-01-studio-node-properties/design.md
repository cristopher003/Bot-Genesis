# Design: studio-node-properties

## Technical Approach

Inspector tipado por tipo de nodo. `StudioEditor` ya rastrea `selectedNodeIds`; `compileCanvas` copia `node.data` → FlowIR `config`. Panel de propiedades, defaults mínimos al crear proveedores, y validación pre-save con los mismos validators de `@bot-genesis/provider-contracts` que control-plane (`NODE_CONFIG_VALIDATORS`), sin generador JSON Schema.

## Architecture Decisions

| Decision | Options | Tradeoff | Choice |
|----------|---------|----------|--------|
| Form builder | Typed forms / JSON Schema form / raw JSON | Schema-form = deps + UX genérica; JSON = frágil | **Typed forms** per `llm`/`stt`/`tts`/`http_tool` |
| File split | All in StudioEditor / Panel + helpers | Monolito vs archivos mínimos | **`NodePropertiesPanel.tsx`** (+ helpers inline o `provider-field-utils.ts` si hace falta) |
| Defaults vs block | Seed full fake config / seed `schemaVersion` only / block-only | Inventar model engaña; vacío rompe save | **Seed `schemaVersion: "2026-01"`** en add de proveedor; **bloquear save** hasta `validate*` válido |
| Client Ajv | Import validators in Client Component / Server Action / duplicate checks | `createRequire` + Ajv no es browser-safe | **Server Action** en studio-web que importa provider-contracts (misma semántica que CP: `{ schemaVersion: canvas.schemaVersion, ...node.data }`) |
| Empty optionals | Keep `""` / omit key | `minLength: 1` falla con `""` | **Omit** optional keys when blank/cleared |
| Secrets | Value inputs / env var name only | ADR-0009 | **Solo nombres** (`apiKeyEnvVar` / `authEnvVar`) |
| Multi-select | Edit all / first only / message | Ambigüedad | Panel: **un solo nodo**; si 0/>1 → mensaje vacío/guía |
| Layout | Overlay / under palette / 4th column | Overlay tapa lienzo | **Aside propiedades** entre lienzo y playground; CSS grid 4 cols |

## Data Flow

```
Select node → StudioEditor selectedNodeIds
     → NodePropertiesPanel (typed form by node.type)
     → onChange patch → canvas.nodes[].data (omit empty optionals)
     → page dirty
Save → Server Action validateProviderNodeConfigs(canvas)
     → OK: compileCanvas → controlPlane.saveVersion
     → Fail: Spanish alert, no save
chat_input / chat_output → no provider form; validators map null (skip)
```

```mermaid
sequenceDiagram
  participant U as Author
  participant E as StudioEditor
  participant P as NodePropertiesPanel
  participant V as validateProviderNodeConfigs
  participant CP as control-plane

  U->>E: select provider node
  E->>P: node + data
  U->>P: edit provider/model/...
  P->>E: patch node.data
  U->>E: Guardar
  E->>V: canvas
  alt invalid
    V-->>U: error ES (nodeId/type)
  else valid
    E->>CP: canvas + flowIr
  end
```

## File Changes

| File | Action | Description |
|------|--------|-------------|
| `apps/studio-web/app/components/studio/NodePropertiesPanel.tsx` | Create | Inspector: forms tipados ES; empty states; chat I/O sin campos |
| `apps/studio-web/app/lib/validate-provider-nodes.ts` | Create | `"use server"`; map tipo→`validate*ProviderConfig`; first violation |
| `apps/studio-web/app/components/studio/StudioEditor.tsx` | Modify | Mount panel; `updateNodeData`; defaults on `addNode` for providers |
| `apps/studio-web/app/projects/[projectId]/bots/[botId]/page.tsx` | Modify | Call validate before compile/save; surface ES errors |
| `apps/studio-web/app/globals.css` | Modify | Grid 4 columnas + estilos `.node-properties` (tokens dark existentes) |
| `apps/studio-web/package.json` | Modify | Dep `@bot-genesis/provider-contracts` |
| `apps/studio-web/test/studio-editor.test.tsx` | Modify | Select + edit LLM `node.data` |
| `apps/studio-web/test/studio-flow.test.tsx` | Modify | Save blocked if empty provider; save OK with valid LLM config |

**Unchanged**: `packages/provider-contracts`, control-plane validators (solo consumo).

## Interfaces / Contracts

```ts
// NodePropertiesPanel
type Props = {
  node: { id: string; type: string; data: Record<string, unknown> } | null;
  selectionCount: number;
  onChangeData: (nodeId: string, data: Record<string, unknown>) => void;
};

// validate-provider-nodes (server)
type Violation = { nodeId: string; nodeType: string; message: string };
declare function validateProviderNodeConfigs(canvas: Canvas): Promise<Violation | null>;
```

Field sets (required★):  
- **llm**: schemaVersion★, provider★, model★; opt systemPrompt, temperature, maxTokens, topP, stream, baseUrl, apiKeyEnvVar  
- **stt**: schemaVersion★, provider★; opt model, language, sampleRateHz, apiKeyEnvVar  
- **tts**: schemaVersion★, provider★, model★, voice★; opt language, format, speakingRate, apiKeyEnvVar  
- **http_tool**: schemaVersion★, method★, url★; opt timeoutMs, authEnvVar; headers/body as optional JSON text (parse→object)  

Defaults on add (providers only): `{ schemaVersion: "2026-01" }`. No invented provider/model/voice.

## Testing Strategy

| Layer | What | Approach |
|-------|------|----------|
| Unit | Panel writes `node.data`; defaults on add | Vitest + Testing Library (`studio-editor`) |
| Integration | Save path validate→saveVersion | Extend `studio-flow`: invalid LLM blocked; valid LLM calls `saveVersion` |
| E2E | — | Out of scope |

## Migration / Rollout

No migration. Existing canvases with `data: {}` on providers become editable; save stays blocked until filled (same as CP today). Rollback = revert studio-web UI/tests.

## Open Questions

- [x] Browser Ajv → resuelto: Server Action (no Client import de validators).
- [x] LLM opcionales v1: required + systemPrompt, temperature, apiKeyEnvVar (+ resto si cabe).
- [x] http_tool headers/body: JSON textarea opcional; error de parse en español.
