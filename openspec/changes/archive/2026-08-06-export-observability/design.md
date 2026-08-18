# Design: export-observability

## Approach

No nuevo paquete: **encender** `packages/observability` + `flow_executor` en
standalone y documentarlo en el deploy pack.

```
serve lifespan:
  init_observability(service_name, version, otlp_endpoint=env|default)
  load_bundle → app.state.bundle
  yield
  handle.shutdown()

GET /health  → info rica (compat)
GET /ready   → {status:"ready"} | 503
POST /run    → extract(traceparent) → run_bundle → log JSON + metrics
```

## Decisions

| Decisión | Elección | Razón |
|----------|----------|-------|
| Ready vs health | Ambos; Compose usa `/ready` | Health sigue rico para webchat/ops |
| OTEL endpoint | `OTEL_EXPORTER_OTLP_ENDPOINT` opcional | Sin collector → default localhost (no bloquea) |
| Service name | `OTEL_SERVICE_NAME` o `standalone-runtime` | Override por bot |
| Metrics | `run_requests` counter + `run_duration_ms` histogram | OTLP; sin scrape Prometheus |
| Logs | JSON stdout en `/run` + `trace_id` en `log_event` | Correlación sin stack UI |

## Non-goals

Grafana/Jaeger managed, alertas, retención.
