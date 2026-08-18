#!/usr/bin/env bash
# Beta smoke gate (Fase 6): validate example bundle → serve → /health + /run.
# Optional: build deploy-pack sidecars via Node when available.
# Exit non-zero on any failure. No Docker required for the default path.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

BUNDLE="${BETA_SMOKE_BUNDLE:-$ROOT/examples/exported-bot}"
HOST="${BETA_SMOKE_HOST:-127.0.0.1}"
PORT="${BETA_SMOKE_PORT:-18080}"
BASE="http://${HOST}:${PORT}"
SERVE_PID=""

cleanup() {
  if [[ -n "${SERVE_PID}" ]] && kill -0 "${SERVE_PID}" 2>/dev/null; then
    kill "${SERVE_PID}" 2>/dev/null || true
    wait "${SERVE_PID}" 2>/dev/null || true
  fi
}
trap cleanup EXIT

echo "==> [1/4] validate bundle: ${BUNDLE}"
uv run bot-genesis-run validate "${BUNDLE}"

echo "==> [2/4] serve on ${BASE}"
uv run bot-genesis-run serve "${BUNDLE}" --host "${HOST}" --port "${PORT}" &
SERVE_PID=$!

echo "==> waiting for /health"
for _ in $(seq 1 40); do
  if curl -fsS "${BASE}/health" >/tmp/bg-beta-health.json 2>/dev/null; then
    break
  fi
  if ! kill -0 "${SERVE_PID}" 2>/dev/null; then
    echo "serve process exited before becoming healthy" >&2
    exit 1
  fi
  sleep 0.25
done

if ! curl -fsS "${BASE}/health" >/tmp/bg-beta-health.json; then
  echo "health check failed" >&2
  exit 1
fi
python3 - <<'PY'
import json, sys
body = json.load(open("/tmp/bg-beta-health.json", encoding="utf-8"))
assert body.get("status") == "ok", body
assert "api" in body.get("channels", []), body
assert "webchat" in body.get("channels", []), body
print("health ok:", body.get("botId"), body.get("version"))
PY

echo "==> [3/4] POST /run"
FLOW_ID="$(python3 -c 'import json; print(json.load(open("'"${BUNDLE}"'/manifest.json"))["botId"])')"
VERSION="$(python3 -c 'import json; print(json.load(open("'"${BUNDLE}"'/manifest.json"))["version"])')"
curl -fsS -X POST "${BASE}/run" \
  -H "content-type: application/json" \
  -d "{\"schemaVersion\":\"2026-01\",\"flowId\":\"${FLOW_ID}\",\"version\":\"${VERSION}\",\"input\":{\"text\":\"beta-smoke\"}}" \
  >/tmp/bg-beta-run.json
python3 - <<'PY'
import json
body = json.load(open("/tmp/bg-beta-run.json", encoding="utf-8"))
assert body.get("status") == "success", body
assert body.get("output", {}).get("text") == "beta-smoke", body
print("run ok: status=success text=", body["output"]["text"])
PY

echo "==> [4/4] webchat HTML"
curl -fsS "${BASE}/" | grep -qi "<html"
curl -fsS "${BASE}/" | grep -q "/run"

if command -v node >/dev/null 2>&1 && [[ -f "$ROOT/packages/export-import/dist/index.js" ]]; then
  echo "==> optional deploy-pack sidecar check (Node)"
  node "$ROOT/scripts/check-deploy-pack.mjs" "${BUNDLE}"
else
  echo "==> skip deploy-pack Node check (node or export-import dist missing)"
fi

echo "==> beta-smoke PASSED"
