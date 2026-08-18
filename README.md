# Bot-Genesis

Plataforma visual **export-first** para diseñar, versionar, exportar y ejecutar bots sin
acoplar el artefacto publicado al Studio o al Control Plane.

## Requisitos

- Node.js 20 o superior y pnpm 9
- Python 3.11 o superior y [uv](https://docs.astral.sh/uv/)
- Docker con Compose v2

## Quickstart verificable

Desde la raíz:

```bash
pnpm install --frozen-lockfile
uv sync --frozen
docker compose config --quiet
docker compose up --build
```

Cuando los servicios estén listos:

- Studio: <http://localhost:3000>
- Control Plane API: <http://localhost:3001>
- Runtime API: <http://localhost:8000>
- PostgreSQL: `localhost:5432`

Detén el stack con `docker compose down`. Los valores incluidos en Compose son sólo para
desarrollo; no deben reutilizarse en producción.

## Verificación local

```bash
pnpm turbo run lint typecheck test build
uv run ruff check .
uv run ruff format --check .
uv run pytest
```

Las pruebas de integración Node requieren PostgreSQL:

```bash
pnpm --filter @bot-genesis/control-plane-api db:migrate
pnpm turbo run test:integration
```

## Documentación

- [Visión de producto](docs/product-vision.md)
- [Manual de usuario (beta)](docs/manual-usuario.md)
- [Casos de uso post-beta (prioridades 1–5)](docs/casos-uso-post-beta.md)
- [Criterios de paridad comercial (north-star Talent)](docs/criterios-paridad-comercial.md)
- [Ejemplo recruitment-lite](examples/commercial-recruitment-lite/)
- [Roadmap vigente hacia la beta estable](docs/roadmap-beta-estable.md)
- [Arquitectura y guía del monorepo](docs/architecture/overview.md)
- [Esquemas canónicos](docs/schemas/README.md)
- [Cómo contribuir](CONTRIBUTING.md)
- [Paquete de arranque histórico](paquete-arranque-plataforma-bots.md)
- [Changes y especificaciones OpenSpec](openspec/)

El runtime de bundles se demuestra por separado porque no pertenece al stack de desarrollo
de la plataforma:

```bash
docker compose -f docker-compose.bundle.yml build
docker compose -f docker-compose.bundle.yml run --rm standalone-runtime validate /bundle
docker compose -f docker-compose.bundle.yml run --rm standalone-runtime run /bundle --input /bundle/input.json
```
