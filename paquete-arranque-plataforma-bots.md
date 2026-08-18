# Paquete de arranque para desarrollar una plataforma visual de bots exportables

> **Estado: documento inicial/histórico.** Conserva el PRD, ADRs y backlog con los que
> comenzó el proyecto; no representa el orden actual de implementación. El roadmap vigente
> es [`docs/roadmap-beta-estable.md`](docs/roadmap-beta-estable.md).

## Propósito

Este documento reunió lo necesario para iniciar el desarrollo de una plataforma visual de bots y agentes con arquitectura export-first. Se conserva como paquete maestro de arranque e historia de las decisiones iniciales. Incluye PRD, backlog inicial, decisiones de arquitectura, estructura de monorepo, esquemas base, criterios de éxito y un prompt maestro de implementación.

La estructura propuesta usa PRD para definir el producto, ADRs para fijar decisiones arquitectónicas, y observabilidad desde el inicio con OpenTelemetry para trazabilidad distribuida entre servicios.[cite:81][cite:73][cite:80][cite:88] El objetivo es reducir ambigüedad y evitar que el desarrollo arranque solo con ideas generales o con un diseño demasiado dependiente del editor visual.

# PRD

## Resumen del producto

El producto será una plataforma web para diseñar bots y agentes mediante nodos visuales, probarlos en un studio, versionarlos, exportarlos y desplegarlos de forma independiente fuera de la plataforma principal. El valor diferencial principal es que los bots serán portables y ejecutables sin depender del studio una vez publicados.

## Problema que resuelve

Las herramientas visuales existentes muestran que el patrón de crear flujos y exponerlos como APIs o exportarlos es útil, pero también revelan debilidades frecuentes: acoplamiento al formato interno, fragilidad entre versiones y riesgo de exponer metadatos de credenciales durante export/import.[cite:37][cite:47][cite:55][cite:59][cite:62] Este producto debe resolver eso con una representación ejecutable estable, paquetes exportables saneados y runtime desacoplado.

## Usuarios objetivo

### Usuario 1: desarrollador técnico

Quiere crear bots complejos con LLM, tools, STT, TTS y canales sin perder control del despliegue ni quedar encerrado en un solo proveedor.

### Usuario 2: equipo de producto técnico

Quiere diseñar y probar bots rápidamente, iterar en un studio visual y luego publicar o exportar sin rehacer lógica en código.

### Usuario 3: empresa o cliente self-hosted

Quiere recibir un paquete desplegable y ejecutarlo en su propia infraestructura, con sus propios secretos y controles.

## Propuesta de valor

- Construcción visual de bots y agentes.
- Compatibilidad multi proveedor para LLM, STT, TTS y herramientas.
- Exportación portable y despliegue independiente.
- Versionado, observabilidad y evaluación.
- Capacidad de crecer desde bots simples hasta bots de voz y agentes complejos.

## Alcance del MVP

Incluye:
- autenticación básica;
- proyectos, bots y versiones;
- editor visual con 10-15 nodos;
- persistencia de canvas y flujo ejecutable;
- playground de texto;
- voice playground básico;
- exportación de definición;
- exportación de bundle ejecutable;
- deploy como API y webchat;
- logs básicos;
- validación inicial de compatibilidad.

No incluye en MVP:
- telephony enterprise;
- marketplace de plugins;
- billing completo;
- multi región;
- A/B testing avanzado;
- handoff humano complejo;
- SDK público de extensiones.

## Casos de uso principales

1. Crear un bot de chat con LLM y tool HTTP.
2. Crear un bot con STT -> LLM -> TTS.
3. Exportar el bot como paquete ejecutable.
4. Desplegar el paquete con Docker en otro entorno.
5. Reimportar el bot a la plataforma y seguir editándolo.
6. Versionar cambios y comparar comportamiento entre versiones.

## Flujo principal del usuario

1. Crear proyecto.
2. Crear bot.
3. Diseñar flujo en canvas.
4. Configurar proveedores y variables.
5. Probar en playground.
6. Validar compatibilidad.
7. Versionar.
8. Exportar bundle.
9. Desplegar standalone.
10. Observar trazas y métricas.

## Métricas de éxito del MVP

- Tiempo medio para crear un bot simple menor a 30 minutos.
- Exportación exitosa de al menos 95% de bots válidos en entorno de prueba.
- Despliegue standalone exitoso en Docker para flujos soportados.
- Trazabilidad mínima disponible por ejecución y por nodo.
- Capacidad de cambiar proveedor compatible sin rediseñar el flujo.

## Requisitos funcionales

- CRUD de proyectos, bots y versiones.
- Editor visual con nodos y edges.
- Persistencia de canvas.
- Compilación de canvas a IR ejecutable.
- Runtime de ejecución.
- Adaptadores de proveedor.
- Export/import de definición.
- Export de bundle ejecutable.
- Loader de bundles standalone.
- API de ejecución.
- Logs básicos de sesión.

## Requisitos no funcionales

- Esquemas versionados.
- Secretos fuera del paquete exportado.
- Validación de compatibilidad antes de export/import.
- OpenTelemetry desde el inicio para traza distribuida y propagación de contexto entre servicios.[cite:80][cite:88][cite:97]
- Docker Compose para entorno local reproducible.
- Timeouts, retries y logging estructurado.

# ADRs iniciales

## ADR-0001: usar ADRs formales en el repositorio

- **Status**: accepted
- **Contexto**: el producto tiene múltiples decisiones críticas y el equipo necesita trazabilidad sobre contexto y consecuencias.
- **Decisión**: documentar decisiones arquitectónicas relevantes usando ADRs en Markdown con estructura título, estado, contexto, decisión y consecuencias.[cite:81][cite:73]
- **Consecuencias**: mayor claridad técnica, menor rediscusión; requiere disciplina de mantenimiento.

## ADR-0002: arquitectura export-first

- **Status**: accepted
- **Contexto**: el producto debe permitir desplegar bots fuera del studio.
- **Decisión**: todo bot tendrá representación ejecutable independiente del canvas y podrá exportarse como bundle portable.
- **Consecuencias**: mayor complejidad inicial, pero elimina dependencia del panel para producción.

## ADR-0003: doble representación del bot

- **Status**: accepted
- **Contexto**: el formato visual cambia más rápido que la semántica ejecutable.
- **Decisión**: separar `canvas.json` de `flow.ir.json`.
- **Consecuencias**: mejor portabilidad, migraciones más limpias; requiere compilador canvas -> IR.

## ADR-0004: frontend con Next.js + React Flow

- **Status**: accepted
- **Contexto**: se necesita un studio web con canvas complejo y tooling moderno.
- **Decisión**: usar Next.js con TypeScript y React Flow.
- **Consecuencias**: alta productividad para editor visual; aumenta dependencia del ecosistema React.

## ADR-0005: control plane con NestJS

- **Status**: accepted
- **Contexto**: el plano de control tendrá auth, RBAC, CRUDs, websockets, administración y crecimiento tipo SaaS.
- **Decisión**: usar NestJS como servicio principal del control plane.
- **Consecuencias**: modularidad fuerte y buena mantenibilidad; mayor estructura inicial que soluciones minimalistas.

## ADR-0006: runtime de bots en FastAPI + Python

- **Status**: accepted
- **Contexto**: el runtime necesita integrarse bien con ecosistema IA, audio y pipelines avanzados.
- **Decisión**: usar FastAPI + Python para runtime y workers de IA.
- **Consecuencias**: stack híbrido Node/Python; mejor acceso a librerías de IA y audio.

## ADR-0007: PostgreSQL como base central

- **Status**: accepted
- **Contexto**: el dominio tiene muchas entidades relacionales y metadata versionada.
- **Decisión**: usar PostgreSQL como base principal y pgvector para arranque simple de RAG.
- **Consecuencias**: simplicidad operativa inicial; podría requerir stores especializados más adelante.

## ADR-0008: OpenTelemetry desde el inicio

- **Status**: accepted
- **Contexto**: el producto se dividirá entre studio, control plane, runtime y servicios auxiliares.
- **Decisión**: instrumentar servicios con OpenTelemetry desde el inicio y exigir propagación de contexto entre fronteras de servicio.[cite:80][cite:88][cite:97]
- **Consecuencias**: mayor trabajo inicial; mejora mucho debugging, latencia y trazabilidad distribuida.

## ADR-0009: secretos nunca viajan en exports

- **Status**: accepted
- **Contexto**: ecosistemas cercanos han mostrado problemas al exportar workflows con metadata de credenciales o referencias frágiles.[cite:37][cite:55][cite:62]
- **Decisión**: exportar solo referencias y esquemas de secretos, nunca valores reales.
- **Consecuencias**: el despliegue standalone requiere inyección explícita de variables por entorno.

## ADR-0010: monorepo modular

- **Status**: accepted
- **Contexto**: studio, control plane, runtime y paquetes compartidos evolucionarán juntos en fases tempranas.
- **Decisión**: usar monorepo con apps y packages bien delimitados.
- **Consecuencias**: mejor coherencia y shared types; requiere disciplina de boundaries.

# Backlog inicial

## Épica 1: fundación del repositorio

### Historias
- Crear monorepo base con apps y packages.
- Configurar lint, format, testing y CI mínimo.
- Configurar Docker Compose de desarrollo.
- Configurar convenciones de versiones y branches.

## Épica 2: dominio y persistencia

### Historias
- Diseñar esquema relacional inicial.
- Implementar entidades Organization, Project, Bot, BotVersion.
- Implementar migraciones.
- Implementar CRUD básico del control plane.

## Épica 3: esquemas y contratos

### Historias
- Definir `canvas.json`.
- Definir `flow.ir.json`.
- Definir `manifest.json`.
- Crear tipos TypeScript y Pydantic equivalentes.
- Crear validadores de esquema.

## Épica 4: studio MVP

### Historias
- Implementar canvas base con React Flow.
- Implementar librería de nodos MVP.
- Implementar panel de propiedades.
- Guardar canvas y flujo compilado.
- Crear playground de texto.

## Épica 5: runtime MVP

### Historias
- Implementar runtime de nodos básicos.
- Implementar adaptador LLM inicial.
- Implementar STT/TTS iniciales.
- Implementar tool node HTTP.
- Exponer endpoint `/run`.

## Épica 6: export/import

### Historias
- Exportar definición.
- Exportar bundle ejecutable.
- Importar definición validada.
- Crear loader standalone.
- Generar README y `.env.example` automáticos.

## Épica 7: observabilidad

> Para la beta sólo se mantiene la observabilidad mínima integrada en cada fase. La
> observabilidad enterprise (dashboards, SLO, alertas, retención y auditoría avanzada)
> queda post-beta; ver el [roadmap vigente](docs/roadmap-beta-estable.md).

### Historias
- Instrumentar NestJS con OpenTelemetry.
- Instrumentar FastAPI con OpenTelemetry.
- Propagar trace context entre servicios.[cite:80][cite:88]
- Añadir logs estructurados.
- Mostrar trazas básicas por ejecución.

## Épica 8: calidad y release

> La calidad mínima se integra por fase de la beta. El release formal (release candidates,
> promoción, firma/SBOM, release train y rollback automatizado) queda post-beta; este
> backlog se conserva sin borrar su historia.

### Historias
- Smoke tests de bots exportados.
- Tests del compilador canvas -> IR.
- Tests de import/export.
- Pipeline CI básico.
- Documentación de arranque.

# Especificaciones base

## Estructura conceptual de `flow.ir.json`

```json
{
  "schemaVersion": "2026-01",
  "flowId": "bot-001",
  "version": "0.1.0",
  "nodes": [
    {
      "id": "n1",
      "type": "chat_input",
      "config": {},
      "outputs": ["text"]
    },
    {
      "id": "n2",
      "type": "llm",
      "config": {
        "provider": "openai",
        "model": "gpt-4.1"
      },
      "inputs": ["text"],
      "outputs": ["response"]
    },
    {
      "id": "n3",
      "type": "chat_output",
      "config": {},
      "inputs": ["response"]
    }
  ],
  "edges": [
    {
      "from": { "node": "n1", "port": "text" },
      "to": { "node": "n2", "port": "text" }
    },
    {
      "from": { "node": "n2", "port": "response" },
      "to": { "node": "n3", "port": "response" }
    }
  ],
  "policies": {
    "timeoutMs": 30000,
    "maxRetries": 1
  }
}
```

## Estructura conceptual de `manifest.json`

```json
{
  "botId": "bot-001",
  "name": "Bot Demo",
  "version": "0.1.0",
  "schemaVersion": "2026-01",
  "runtime": {
    "type": "standalone-python",
    "minVersion": "0.1.0"
  },
  "capabilities": ["llm", "chat"],
  "providers": {
    "llm": ["openai"]
  },
  "requiredEnv": ["OPENAI_API_KEY"],
  "channels": ["api", "webchat"]
}
```

## Estructura conceptual de `variables.schema.json`

```json
{
  "required": [
    {
      "name": "OPENAI_API_KEY",
      "type": "secret",
      "description": "API key for OpenAI"
    }
  ]
}
```

# Monorepo inicial

```text
repo/
├── apps/
│   ├── studio-web/
│   ├── control-plane-api/
│   ├── runtime-api/
│   └── standalone-runtime/
├── packages/
│   ├── flow-schema/
│   ├── provider-contracts/
│   ├── node-definitions/
│   ├── export-import/
│   ├── observability/
│   └── shared-types/
├── infrastructure/
│   ├── docker/
│   ├── terraform/
│   └── kubernetes/
├── examples/
│   ├── basic-chat-bot/
│   └── basic-voice-bot/
└── docs/
    ├── adr/
    ├── architecture/
    ├── api/
    └── schemas/
```

# Definición de terminado del MVP

El MVP estará terminado cuando:

- se pueda crear un bot simple en el studio;
- se pueda probar en playground;
- se pueda exportar como bundle;
- ese bundle se pueda levantar con Docker;
- se pueda ejecutar por API;
- los secretos se inyecten por variables de entorno;
- haya trazas mínimas entre control plane y runtime;
- se pueda reimportar la definición sin pérdida funcional.

# Prompt maestro para otra IA

Copia y pega este prompt en una IA desarrolladora:

## Prompt

Quiero que construyas una plataforma visual de bots exportables con arquitectura export-first. No respondas con teoría general; entrega diseño e implementación ejecutable por fases, con estructura real de carpetas, archivos, contratos tipados y ejemplos concretos.

### Objetivo del producto

Construir una plataforma que permita:
- crear bots y agentes mediante nodos visuales,
- compilar el canvas a una representación ejecutable independiente,
- probar el bot dentro del studio,
- exportarlo como paquete portable,
- desplegarlo fuera del studio como servicio standalone.

### Reglas obligatorias

1. Separar `canvas.json` de `flow.ir.json`.
2. Nunca incluir secretos reales en exports.
3. Implementar control plane en NestJS.
4. Implementar runtime en FastAPI + Python.
5. Implementar studio en Next.js + React Flow.
6. Usar PostgreSQL como base principal.
7. Añadir OpenTelemetry desde el inicio en servicios principales.
8. Construir primero contratos, esquemas y runtime mínimo; después UI avanzada.
9. Entregar código modular, testeable y extensible.
10. Todo bundle exportado debe poder correr por Docker.

### Alcance del MVP

- auth básica;
- proyectos, bots y versiones;
- canvas con nodos básicos;
- compilación canvas -> Flow IR;
- runtime con nodos chat_input, llm, http_tool, stt, tts, chat_output;
- export/import de definición;
- export de bundle ejecutable;
- endpoint `/run`;
- playground de texto y voz básico;
- trazas mínimas.

### Entregables por fase

#### Fase 1
- monorepo base,
- estructura de carpetas,
- setup de lint/test/CI,
- Docker Compose,
- esquema de base de datos,
- contratos TypeScript y Pydantic,
- JSON schemas base.

#### Fase 2
- NestJS control plane,
- CRUD de proyectos/bots/versiones,
- autenticación básica,
- PostgreSQL migrations,
- APIs documentadas.

#### Fase 3
- runtime FastAPI,
- executor básico de Flow IR,
- adaptador inicial OpenAI,
- adaptador STT/TTS inicial,
- tool node HTTP,
- endpoint `/run`.

#### Fase 4
- studio Next.js,
- React Flow editor,
- panel de nodos,
- inspector de propiedades,
- persistencia del canvas,
- compilador canvas -> IR,
- playground.

#### Fase 5
- export/import,
- generación de manifest,
- `.env.example`,
- README automático,
- Dockerfile de runtime standalone,
- smoke tests.

#### Fase 6
- OpenTelemetry,
- trazas distribuidas,
- logs estructurados,
- panel básico de ejecuciones.

### Formato de respuesta esperado

Para cada fase, entrega:
- árbol de carpetas,
- archivos completos,
- comandos de instalación,
- explicación breve,
- tests mínimos,
- ejemplos de uso,
- siguiente fase recomendada.

### Requisito de calidad

No generes placeholders vacíos. Si un módulo no se implementa completo, entrégalo como stub explícito y documentado con interfaces y TODOs concretos. Prioriza código funcional sobre texto ornamental.

# Próximo orden de ejecución recomendado

1. Crear repo y monorepo.
2. Definir JSON schemas y contratos.
3. Modelar base de datos.
4. Implementar control plane.
5. Implementar runtime.
6. Implementar compilador canvas -> IR.
7. Implementar studio.
8. Implementar export/import.
9. Implementar standalone runtime.
10. Añadir observabilidad y hardening.

# Cierre operativo

Con este paquete ya existe una base suficientemente concreta para iniciar el desarrollo sin depender de improvisación continua. La parte más importante es respetar los límites entre canvas, IR, runtime y bundle exportable, porque ahí está el diferencial estructural del producto frente a builders visuales más cerrados.[cite:37][cite:47][cite:54][cite:56]
EOF && true
