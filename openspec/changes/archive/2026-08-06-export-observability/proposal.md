# Proposal: export-observability

## Intent

Permitir **operar un bot exportado en producción** con la observabilidad mínima
ya diseñada (ADR-0008): OTel cableado en standalone, readiness probe, logs
estructurados con `traceId`, métricas básicas de `/run`, y vars OTEL opcionales
en el deploy pack.

## Scope

### In Scope

- `init_observability` en lifespan de `serve` (endpoint vía `OTEL_EXPORTER_OTLP_ENDPOINT`)
- `GET /ready` (bundle cargado)
- Healthcheck Compose → `/ready`
- Log JSON por `/run` (`traceId`, `sessionId`, `status`, `duration_ms`)
- Contador/histograma mínimos vía `get_meter`
- Propagación W3C inbound en `/run`
- `trace_id` en `flow_executor.log_event`
- Deploy pack: `.env.example` + README OTEL
- Docs runbook / manual / roadmap

### Out of Scope

- Collector en monorepo compose, dashboards, SLO/alertas (Épica 7 avanzada)
- Instrumentación Nest/Control Plane completa
- Prometheus scrape propio

## Success Criteria

- [ ] Standalone exporta spans OTLP cuando hay collector
- [ ] Operador puede probe `/ready` y correlacionar logs ↔ `traceId`
- [ ] Deploy pack documenta OTEL sin secretos
