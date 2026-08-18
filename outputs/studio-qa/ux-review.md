# Revisión UI/UX — Bot Genesis Studio

**Rol:** diseñador de producto senior  
**Fecha:** 12 ago 2026  
**Marca:** no se rediseña (oscuro + púrpura `#8b5cf6` + Inter se mantiene)  
**Enfoque:** discoverability de RAG, densidad del Studio 4 columnas, estados vacíos/loading, copy ES

### Evidencia visual

| Captura | Qué muestra |
|---|---|
| `final_runs/run_1/screenshots/final_execution_01_login.png` | Login (tab Iniciar sesión) |
| `final_runs/run_3/screenshots/final_execution_02_register_tab.png` | Registro |
| `final_runs/run_2/screenshots/final_execution_05_project_page.png` | Proyecto vacío (bots + RAG) — **mejor empty de bots** |
| `final_runs/run_3/screenshots/final_execution_05_project_page.png` | Proyecto con **loading de bots** y RAG ya en empty falso |
| `final_runs/run_1/screenshots/final_execution_06_kb_created.png` | Tras «crear KB»: **sigue el empty** + bots cargando |
| `final_runs/run_1/screenshots/final_execution_07_studio.png` | Constructor visual 4 columnas, 0 nodos |

`run_3` es el más reciente, pero **no incluye** `kb_created`. El único run con `project_page` **y** `kb_created` es `run_1`.

Código cruzado: `apps/studio-web/app/login/page.tsx`, `apps/studio-web/app/projects/[projectId]/page.tsx`, `StudioEditor.tsx`, `NodePropertiesPanel.tsx` (`RagRetrieveForm`), `bots/[botId]/page.tsx`, `globals.css` (`.editor-layout`).

---

## Hallazgos P0/P1/P2

### P0 — El loop RAG no se puede completar sin conocimiento interno

**Problema.** Indexar conocimiento y usarlo en un flujo es un trabajo partido en tres sitios que no se hablan: (1) sección RAG al pie de la página de bots, (2) paleta del Studio, (3) pegar a mano un UUID en el nodo. Un usuario nuevo no descubre el camino.

**Evidencia.**

- En `run_2` / `run_3` project_page la sección se llama «Bases de conocimiento (RAG)» y el copy dice: *«En el Studio del bot usa el nodo RAG Retrieve con el ID de la KB. Requiere secret `OPENAI_API_KEY`»*. Eso es un runbook, no un producto.
- El input es solo placeholder «Nombre de la KB» + botón «Crear KB». Empty: «Aún no hay knowledge bases.» (inglés). Sin ilustración, sin CTA de valor, sin enlace a Secretos.
- En Studio (`run_1` / `07_studio`) «Añadir RAG Retrieve» es el 9.º de **18 botones idénticos**. No hay agrupación aunque `NodeDefinition.category` ya existe (`tool`, `llm`, `logic`…).
- El formulario del nodo (`RagRetrieveForm`) pide `Knowledge base ID`, `topK` y `Query template` en inglés, con hint de `variables._ragContext` y `{{variables._ragContext}}`. No hay `<select>` de KBs del proyecto ni botón copiar.
- En `06_kb_created.png` (el run que debería mostrar la KB creada) la UI **sigue** en «Aún no hay knowledge bases.» No hay toast, ni fila seleccionada, ni ID visible.

**Fix concreto (sin cambiar marca).**

1. **Página de proyecto** (`page.tsx`):
   - Envolver RAG en un `.card` (mismo lenguaje visual que los bots).
   - Empty con el patrón que ya funciona en bots: título + beneficio + CTA. Copy: *«Todavía no hay bases de conocimiento. Crea una para que el bot responda con tus documentos.»* Botón «Crear base».
   - Label visible «Nombre de la base», no solo `aria-label` / placeholder.
   - Tras crear: seleccionar la KB, mostrar ID con botón **Copiar**, toast «Base creada. Ábrela en el Studio con el nodo Recuperar conocimiento.»
   - Link «Configurar OPENAI_API_KEY» → `/settings/secrets` en lugar de la palabra `secret`.
2. **Nodo** (`RagRetrieveForm`): `<select>` poblado con `listKnowledgeBases(projectId)` (nombre + id). Fallback input UUID. Labels ES: «Base de conocimiento», «Fragmentos a recuperar», «Consulta (usa {{text}} por defecto)». Hint de una línea: *«El resultado queda en el contexto del LLM. En el nodo LLM añade {{variables._ragContext}} al prompt de sistema.»*
3. **Paleta** (`StudioEditor.tsx`): grupo «Conocimiento» arriba o con badge; label «Recuperar conocimiento» (el type `rag_retrieve` no cambia).

---

### P0 — Empty falso de RAG mientras los bots cargan

**Problema.** La lista de bots respeta `loading`; la sección RAG **no**. Durante la carga inicial se pinta «Aún no hay knowledge bases.» aunque la petición de KBs no haya terminado. El usuario cree que no hay nada y puede crear duplicados.

**Evidencia.** `run_3/05_project_page.png` y `run_1/06_kb_created.png`: dos cards «Cargando bot…» **y** empty de RAG al mismo tiempo. En código, el bloque RAG está **fuera** del ternario `loading ? … : bots`.

```123:175:apps/studio-web/app/projects/[projectId]/page.tsx
        {loading ? (
          <div className="grid" aria-label="Cargando bots">
            {[1, 2].map((item) => (
              <div className="card" key={item}>
                Cargando bot…
              </div>
            ))}
          </div>
        ) : bots.length ? (
          // ...
        ) : (
          <section className="empty">…</section>
        )}

        <section style={{ marginTop: "2rem" }} aria-labelledby="kb-heading">
          // …
          {knowledgeBases.length === 0 ? (
            <p className="muted">Aún no hay knowledge bases.</p>
          ) : (
```

**Fix concreto.** Un solo `loading` de página (o `loadingBots` + `loadingKbs`). Mientras carga: skeleton de 2 cards **y** skeleton de la sección RAG (input + 1 fila). Empty de KB solo si `!loading && knowledgeBases.length === 0`. Tras `createKb` / `ingest`: no vaciar la lista; `aria-live` «Base creada» / «Texto indexado». Sustituir «Cargando bot…» por cards con `aria-busy` y bloque gris (shimmer CSS `opacity` pulse 150–300 ms; respetar `prefers-reduced-motion` que ya está en `globals.css`).

---

### P1 — Studio de 4 columnas: el lienzo no es el protagonista

**Problema.** El trabajo real es el flujo. Hoy el grid es `220px | 1fr | 280px | 310px` (mínimo ~1130 px de chrome). Paleta + propiedades + playground se comen el canvas. En `07_studio` el lienzo es un rectángulo vacío estrecho; el playground a la derecha está saturado (versiones, nota de plugins, cola HITL, burbuja, sesión, adjuntos, dos CTAs).

**Evidencia.** `final_execution_07_studio.png`: 18 botones «Añadir …» a la izquierda; playground con «Cola HITL», «Sin sesiones waiting», «Browse…», «Ejecutar borrador». Toolbar superior: 5 acciones de peso similar (Guardar, **Publicar nueva versión** como primario, Exportar versión, Exportar paquete de despliegue, Importar bundle). Con 0 nodos, el CTA más fuerte es **publicar**.

**Fix concreto.**

1. **Layout por defecto a 3 columnas:** Bloques | Flujo | Propiedades. Playground como 4.ª columna **colapsable** (toggle «Probar» en el header, `aria-pressed`) o pestaña inferior. En `globals.css`:  
   `grid-template-columns: 220px minmax(0,1fr) 280px;` y `.editor-layout.playground-open { grid-template-columns: 200px minmax(0,1fr) 260px 300px; }`.
2. **Playground en 3 pestañas:** Probar | Versiones | HITL. Mover la nota de `BOT_GENESIS_PLUGIN_DIRS` a `<details>`. Composer fijo abajo; cola HITL solo en su pestaña.
3. **Toolbar:** primario = «Guardar borrador» (o nada si autosave). «Publicar» secondary. Agrupar export/import en un menú «Más» (un solo botón, no tres).
4. **Paleta:** quitar el prefijo «Añadir» (el `aria-label` ya lo dice). Agrupar por `category` con headings: Entrada, IA, Herramientas, Lógica, Salida. Input «Buscar bloque» arriba. `registry.list()` ya devuelve `category`.

---

### P1 — Empty del lienzo enseña a borrar, no a empezar

**Problema.** Con 0 nodos el canvas muestra «0 nodos · clic hasta resaltar, luego Supr». Eso es un atajo de power user. El empty de **Propiedades** sí está bien («Selecciona un nodo…» en caja dashed). El del flujo no.

**Evidencia.** `07_studio.png`, columna Flujo. Código en `StudioEditor.tsx` (`node-toolbar`).

**Fix concreto.** Si `canvas.nodes.length === 0`, overlay centrado en el canvas (no sustituir React Flow):

- Título: «Tu flujo está vacío»
- Cuerpo: «Empieza con Entrada de chat y una respuesta. Para usar documentos, añade Recuperar conocimiento.»
- Dos botones: «Añadir entrada de chat» (llama a `addNode("chat_input")`) y «Añadir recuperar conocimiento».
- El hint de Supr pasa a un tooltip del toolbar cuando ya hay nodos.

---

### P1 — Copy ES inconsistente (producto en español, jerga en inglés)

**Problema.** El chrome está en ES; los conceptos que el usuario debe **encontrar** están en inglés. Eso rompe búsqueda mental y el tono «construye agentes con claridad».

**Evidencia.**

| Dónde | Copy actual | Problema |
|---|---|---|
| Login | Label «Email» | Debería ser «Correo electrónico» |
| Login | Sin «Mostrar contraseña» | Estándar de formularios |
| Proyecto RAG | «knowledge bases», «secret», «KB», «RAG Retrieve» | Mezcla |
| Paleta | Chat Input, LLM, Speech to Text, HTTP Tool, RAG Retrieve, Await External, Set Variable, If / Else, Switch | 18 labels EN |
| Playground | «Sin sesiones waiting», «Cola HITL», «Browse…» | EN nativo del `<input type=file>` |
| Nodo RAG | Knowledge base ID, topK, Query template | EN |

**Fix concreto — glosario de UI (no cambiar `type` ni IR):**

| Interno | Label UI |
|---|---|
| Chat Input | Entrada de chat |
| LLM | Modelo de lenguaje |
| RAG Retrieve | Recuperar conocimiento |
| HTTP Tool | Llamada HTTP |
| Speech to Text | Voz a texto |
| Text to Speech | Texto a voz |
| Chat Output | Salida de chat |
| Text Response | Respuesta de texto |
| Await External | Esperar intervención |
| Channel Response | Respuesta de canal |
| Set Variable | Guardar variable |
| If / Else | Si / si no |
| Knowledge base ID | Base de conocimiento |
| Email | Correo electrónico |
| Sin sesiones waiting | No hay sesiones en espera |
| Browse… | «Elegir archivos» vía `<label class="button secondary">` sobre el input hidden |

Mantener RAG entre paréntesis **una vez** en el heading de la página de proyecto: «Bases de conocimiento (RAG)». En el resto, «conocimiento» / «base».

Login (`login/page.tsx`): toggle mostrar/ocultar contraseña; `autocomplete` ya está bien; mover `{error}` **arriba** del botón (junto al primer campo); `type="email"` se queda.

---

### P2 — Login pulido pero incompleto para un Studio

**Problema.** La card está bien (marca BG, eyebrow, tabs, CTA púrpura, skip-link). Faltan microinteracciones de formulario.

**Evidencia.** `01_login.png` y `02_register_tab.png`. Código: no hay `type="button"` de visibilidad; no hay enlace de recuperación; el error va **después** del submit; registro pide 12 caracteres (bien) pero no confirma contraseña.

**Fix concreto.** Toggle de visibilidad (icono SVG, `aria-pressed`). Error con `role="alert"` ya existe: colocarlo bajo el campo o encima del CTA. Registro: opcional confirmar contraseña (P2). «¿Olvidaste tu contraseña?» solo cuando exista el endpoint; no inventar el flujo. `pending`: el texto «Procesando…» está bien; añadir `aria-busy` en el `<form>`.

---

### P2 — Loading de bots es texto, no esqueleto

**Problema.** «Cargando bot…» dentro de una card vacía no reserva la jerarquía (eyebrow / título / CTA) y parece un bot real llamado «Cargando».

**Evidencia.** `run_3/05` y `run_1/06`. Contrastar con empty de bots en `run_2/05` («Este proyecto está listo» + «Crear bot»), que **sí** es el patrón correcto.

**Fix concreto.** Reutilizar `.card` con bloques `div` de 12px / 20px / 14px de alto, `background: var(--surface-raised)`, clase `.skeleton`. El empty de bots **no se toca** (está bien). Aplicar el mismo `.empty` dashed a RAG.

---

### P2 — Orientación: el H1 del proyecto es siempre «Bots»

**Problema.** Breadcrumb `Studio / Proyectos / Bots` y H1 «Bots» no muestran el nombre del proyecto. En `run_1` el workspace tiene «Proyecto QA»; al entrar, el usuario pierde ese nombre.

**Fix concreto.** `crumbs={[ "Proyectos", projectName ]}` y H1 = nombre del proyecto. Subtítulo: «Bots y bases de conocimiento». CTA «Nuevo bot» se queda.

---

### P2 — Playground y paleta: targets y scroll anidado

**Problema.** `.palette button` tiene `padding: 8px` sobre `min-height: 44px` global: 18 filas ≈ 900 px de scroll en una columna de 220 px. Playground apila HITL + mensajes (`max-height: 440px`) + composer: tres scrolls anidados.

**Fix concreto.** Paleta con categorías colapsables (IA/herramientas abiertas por defecto). Playground: un solo scroll en `.messages`; composer `position: sticky; bottom: 0`.

---

## Qué está bien

No hay que rediseñar la marca ni el sistema visual. El Studio ya se siente producto, no mock.

- **Identidad coherente:** fondo `#0b0b10`, surface, púrpura de CTA y marca BG, glow radial en auth. Login y registro comparten card, tabs y jerarquía (título grande + muted + CTA full-width).
- **Español en el chrome:** «Bienvenido de nuevo», «Crea tu espacio de trabajo», «Construye agentes con claridad», «Cerrar sesión», «Conectado», «Nuevo bot», «Guardar borrador».
- **Accesibilidad de base:** skip-link, `:focus-visible` 3px, `min-height: 44px` en botones, `role="tab"` / `aria-selected`, `role="alert"` en errores, `aria-live` en loading, `prefers-reduced-motion` global, labels en login/registro.
- **Empty de bots (run_2):** caja dashed, título «Este proyecto está listo», beneficio, CTA «Crear bot». Es el patrón a clonar en RAG y en el canvas.
- **Empty de propiedades:** «Selecciona un nodo para editar sus propiedades» en dashed — claro y correcto.
- **Estados de acción en código:** `Procesando…`, `Creando…`, `Indexando…`, `Guardando…`, `Publicando…`, botones `disabled` durante async (guideline de loading buttons).
- **Registro:** helper «Usa al menos 12 caracteres» + `minLength={12}` — formulario honesto.
- **Status de conexión** (punto verde + «Conectado») y status de borrador (punto + «Borrador nuevo») dan sistema vivo.
- **Dialog de nuevo bot:** título, cancelar, primario, `aria-modal` — no improvisar otro patrón.
- **Responsive ya pensado:** a 1100 px el playground baja; a 900 px el shell se apila. Hay que **elegir** 3 columnas en desktop, no inventar breakpoints nuevos.

---

## Top 3 cambios a implementar YA

### 1. Cerrar el loop RAG (página + nodo + feedback)

Es el único cambio que desbloquea la feature. En la página de proyecto: loading/empty/éxito reales, label ES, copiar ID, enlace a secretos. En el nodo: **selector de bases** en lugar de pegar UUID. Sin esto, el resto de copy y densidad no importa: el usuario no llega a usar RAG.

Archivos: `apps/studio-web/app/projects/[projectId]/page.tsx`, `NodePropertiesPanel.tsx` (`RagRetrieveForm`).

### 2. Paleta agrupada y RAG visible

Dejar de listar 18 «Añadir X». Grupos por `category`, búsqueda, labels ES, «Recuperar conocimiento» destacado (badge o grupo Conocimiento). Quitar el prefijo «Añadir». El canvas vacío ofrece CTA al primer nodo y a RAG.

Archivos: `StudioEditor.tsx`, `packages/node-definitions/src/index.ts` (solo `label`, no `type`).

### 3. Studio a 3 columnas + Playground colapsable

Lienzo primero. Playground detrás de «Probar». Toolbar: un primario (guardar), publicar secondary, export/import en «Más». HITL y plugins fuera de la primera vista.

Archivos: `apps/studio-web/app/projects/[projectId]/bots/[botId]/page.tsx`, `globals.css` (`.editor-layout`).

---

### Fuera de alcance (a propósito)

- Nuevo logo, paleta o tipografía.
- Forgot-password hasta que exista API.
- Confirmar contraseña (nice-to-have).
- Renombrar tipos IR (`rag_retrieve`, etc.).
- Mover RAG a una ruta `/projects/:id/knowledge` — no hace falta si el card de la página de proyecto queda claro.

**Criterio de listo:** un usuario que nunca leyó el manual puede crear una base, verla seleccionada, abrir el Studio, encontrar «Recuperar conocimiento» sin scroll-cazar, elegir la base en un select y probar el borrador sin que el playground tape el flujo.
