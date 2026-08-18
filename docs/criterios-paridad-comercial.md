# Criterios de paridad comercial (north-star)

Lista de aceptación para que un bot **exportado** con Bot Genesis se comporte
como un bot comercial complejo (referencia de estrés: TALENT_WSS / Talent
WhatsApp). Son criterios **horizontales**: aplican igual a reclutamiento,
soporte, pedidos u onboarding.

## A. Experiencia conversacional

| # | Criterio | Estado plataforma | En `commercial-recruitment-lite` |
|---|----------|-------------------|----------------------------------|
| A1 | Máquina de pasos entre turnos (`variables.step` + sesión) | ✅ | ✅ |
| A2 | Menú inicial con opciones claras | ✅ | ✅ botones |
| A3 | Consentimiento / confirmaciones explícitas | ✅ | ✅ |
| A4 | Captura de datos uno a uno (empresa, zona, nombre…) | ✅ | ✅ |
| A5 | Listado y selección de ítems (vacantes / tickets / productos) | ✅ botones/lista | ✅ demo estática |
| A6 | Pedir y recibir archivo (CV, factura, foto) | ✅ metadata | ✅ paso `cv_upload` |
| A7 | Confirmación final + cierre de sesión | ✅ `_endSession` | ✅ |
| A8 | Salida / cancelación en cualquier menú relevante | ✅ | ✅ |

## B. Canal

| # | Criterio | Estado | Notas |
|---|----------|--------|-------|
| B1 | Corre en API + webchat con el mismo FlowIR | ✅ | |
| B2 | Corre en WhatsApp (webhook, firma, sesión por wa_id) | ✅ | Standalone |
| B3 | Botones / listas interactivos outbound | ✅ | `channel_response` |
| B4 | Tap de botón → siguiente paso (`reply.id` = texto) | ✅ | |
| B5 | Documento/imagen inbound → `_attachments` | ✅ | Sin OCR en runtime |
| B6 | Plantillas marketing Meta / stickers | ❌ | Fuera de alcance actual |

## C. Integraciones (dominio del cliente)

| # | Criterio | Estado | Notas |
|---|----------|--------|-------|
| C1 | Consultar backend propio vía `http_tool` | ✅ | Vacantes reales = tu API |
| C2 | Enviar metadata de archivo a backend de parseo | ✅ patrón | Lite usa demo local |
| C3 | Secretos solo por nombre en export | ✅ | |
| C4 | Colas / Redis / workers del sistema Talent | ❌ en core | Siguen en backend cliente |

## D. Export

| # | Criterio | Estado |
|---|----------|--------|
| D1 | Bundle validable (`bot-genesis-run validate`) | ✅ |
| D2 | `serve` sin Control Plane | ✅ |
| D3 | Mismo flujo en playground y standalone | ✅ objetivo |

## E. Fuera de paridad “experiencia” (no bloquean el lite)

- Consola HITL / agentes humanos en Studio  
- Nudges de inactividad  
- Palette Studio para plugins de nodo (los plugins firmados sí existen en standalone)  
- OCR/scoring dentro del runtime  

**Nota:** el await externo / handoff de plataforma (`await_external` →
`status: waiting` + resume por `/run`) está disponible; la UI de agentes
humanos sigue fuera. Plugins de nodo firmados: ver manual § standalone.

## Cómo usar estos criterios

1. **Plataforma:** una épica nueva MUST mejorar filas A–D en términos generales.  
2. **Ejemplo Talent-like:** [`examples/commercial-recruitment-lite/`](../examples/commercial-recruitment-lite/) debe cumplir A1–A8, B1–B5 y D1–D2 con datos demo.  
3. **Paridad Talent producción:** conectar C1–C2 a APIs Talent Room reales (sin cambiar el core de Genesis).
