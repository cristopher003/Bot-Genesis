# Runbook: release train y promoción de bots

Primer slice de **Épica 8** (`openspec/changes/archive/2026-08-06-release-train/`). Versiona y
publica la imagen **standalone-runtime**; la promoción de bots exportados es
manual (sin entornos en Control Plane).

## 1. Cortar un release

1. Actualiza [`VERSION`](../../VERSION) (SemVer `X.Y.Z`).
2. Mueve entradas de `[Unreleased]` a `## [X.Y.Z] - YYYY-MM-DD` en
   [`CHANGELOG.md`](../../CHANGELOG.md).
3. Commit en `main`.
4. Tag y push:

```bash
bash scripts/check-version.sh
VERSION=$(tr -d '[:space:]' < VERSION)
git tag "v${VERSION}"
git push origin "v${VERSION}"
```

5. El workflow [`.github/workflows/release.yml`](../../.github/workflows/release.yml):
   - construye `apps/standalone-runtime/Dockerfile`
   - publica `ghcr.io/bot-genesis/standalone-runtime:X.Y.Z` y `:sha-<short>`
   - genera SBOM CycloneDX y crea un GitHub Release con el adjunto

También puedes lanzar **Actions → Release → Run workflow** (`workflow_dispatch`)
con la versión del archivo `VERSION`.

### Permisos

El job necesita `packages: write` y `contents: write` (ya declarados). En la
organización GitHub, habilita que Actions escriba en GHCR para este repo.

## 2. Promoción de un bot exportado (manual)

No hay API de “environments” en Control Plane. El artefacto inmutable es:

| Pieza | Rol |
|-------|-----|
| `BotVersion` publicada | Canvas + FlowIR inmutables (Studio publish) |
| Deploy pack ZIP | Compose + bundle + `.env.example` |
| Imagen `:X.Y.Z` | Runtime que ejecuta el bundle |

### Dev

- Build local: `docker build -f apps/standalone-runtime/Dockerfile -t ghcr.io/bot-genesis/standalone-runtime:0.1.0 .`
- O pull de `:sha-…` / pre-release si existe
- Compose del deploy pack apuntando a ese tag

### Staging

1. Publicar versión del bot en Studio (BotVersion fija).
2. Exportar **deploy pack**.
3. En `.env` / compose, imagen `ghcr.io/bot-genesis/standalone-runtime:X.Y.Z`
   (misma `X.Y.Z` que `VERSION` del release validado).
4. Smoke: `GET /ready`, `POST /run`, webchat.

### Prod

1. Mismo ZIP de deploy pack (o re-export de la **misma** BotVersion).
2. Misma imagen `:X.Y.Z` (no reconstruir ad hoc).
3. Secrets solo vía `.env` / secret store del host (ADR-0009).

### Rollback

- Imagen: cambiar tag en compose a la versión anterior publicada en GHCR.
- Bot: redesplegar el deploy pack de una `BotVersion` anterior (o re-exportarla).

## 3. Relación con el deploy pack

El generador de deploy pack ya referencia
`ghcr.io/bot-genesis/standalone-runtime:${runtime.minVersion}` (default
alineado a `0.1.0`). Tras el primer publish real, `docker compose up` puede
hacer pull sin build local. Ver
[`standalone-deploy.md`](./standalone-deploy.md).
