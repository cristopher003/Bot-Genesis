# Visión de producto — Bot Genesis

## Qué es

Bot Genesis es una **herramienta general** para diseñar, probar, publicar y
desplegar bots conversacionales y flujos automatizados — desde bots simples de
un turno hasta aplicaciones comerciales multi-paso con integraciones.

No es un constructor “solo WhatsApp” ni un producto vertical de reclutamiento.
WhatsApp, un bot de vacantes u otros casos concretos son **ejemplos de uso**
sobre capacidades reutilizables (lienzo, estado, HTTP, LLM, export standalone).

## North-star de paridad (sin verticalizar el core)

**Barra de exigencia:** un autor debe poder diseñar en Studio y **exportar** una
app standalone cuya *experiencia de usuario* iguale bots comerciales complejos
(el bot WhatsApp de reclutamiento Talent / TALENT_WSS es el caso de estrés de
referencia).

**Regla de oro:** el dominio (vacantes, CV, pedidos, CRM, etc.) vive en
**backends HTTP del cliente**. Genesis aporta primitivas horizontales + adaptadores
de canal + runtime exportable — no nodos `vacante` / `parse_cv` en el core.

**Criterio multi-dominio:** cada épica de plataforma SHOULD demostrarse con ≥2
ejemplos de dominios distintos (p. ej. reclutamiento lite + FAQ/soporte). Ver
[`criterios-paridad-comercial.md`](./criterios-paridad-comercial.md).

## Principios que guían este plan y los futuros

1. **Canal ≠ producto**  
   El flujo (Canvas/FlowIR) es el artefacto canónico. Los canales (API, webchat,
   WhatsApp, futuros Messenger/voz/…) son adaptadores que traducen mensajes al
   contrato de ejecución. Ningún change MUST acoplar la semántica del flujo a un
   solo canal.

2. **De lo simple a lo comercial complejo**  
   Un bot `chat_input → chat_output` (o + LLM) debe seguir siendo trivial. Las
   mismas primitivas (variables, branching, HTTP, sesión, export) deben poder
   componerse hacia flujos comerciales: menús, formularios multi-turno,
   consultas a CRM/ERP, triaje, onboarding, soporte, etc.

3. **Export-first**  
   Lo que se prueba en Studio draft debe poder publicarse y correr igual en
   standalone, sin amarrar al Control Plane. Eso habilita muchos dominios y
   despliegues distintos.

4. **Capacidades horizontales primero**  
   Priorizar primitivas (sesión, HTTP seguro, branching, playground, canales
   como plugins) sobre verticales de industria. Los ejemplos (reclutamiento,
   FAQ, pedidos) ilustran; no definen el techo del producto.

5. **Ejemplos ≠ alcance**  
   Un ejemplo de dominio (p. ej. menú de vacantes por WhatsApp) MAY motivar una
   épica, pero el diseño y las specs MUST redactarse en términos de capacidades
   generales y escenarios multi-dominio.

6. **Dominio fuera del runtime**  
   Parseo de CV, scoring, colas y reglas de negocio del cliente MUST permanecer
   en servicios externos (o **plugins firmados** del operador), accesibles vía
   `http_tool` / `BOT_GENESIS_PLUGIN_DIRS`.

## Mapa mental de complejidad

| Nivel | Ejemplos | Capacidades típicas |
|-------|----------|---------------------|
| Simple | Echo, FAQ de un turno, reformular con LLM | input → llm/http → output |
| Multi-turno | Menú, encuesta, onboarding, cotización guiada | sesión + `variables.step` + switch |
| Comercial | Pedidos, CRM, soporte con APIs, triaje, postulación | lo anterior + HTTP + canal rico + adjuntos + export |
| Núcleo+ (entregado) | Await+HITL playground+cola, obs. export, plugins Ed25519 + paleta | `await_external`, Cola HITL, OTel, `BOT_GENESIS_PLUGIN_PUBLIC_KEY` |
| Futuro | Épica 7 OTel enterprise; Épica 8+ (cosign) | changes propios |

## Implicación para el roadmap

- La sesión multi-turno, mensajes ricos y adjuntos son capacidades **horizontales**.
- El ejemplo [`examples/commercial-recruitment-lite/`](../examples/commercial-recruitment-lite/)
  demuestra el techo comercial (reclutamiento); [`examples/multi-turn-menu/`](../examples/multi-turn-menu/)
  cubre el segundo dominio (FAQ/menú/soporte).
- El backlog **1–11** del núcleo comercial está **DONE**. Lo siguiente es el
  backlog post-núcleo ordenado en [`roadmap-beta-estable.md`](./roadmap-beta-estable.md)
  (Épicas 7/8; HITL cola multi-sesión entregada en `hitl-waiting-queue`).
