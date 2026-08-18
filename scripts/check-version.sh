#!/usr/bin/env bash
# Validate root VERSION is a single SemVer line (X.Y.Z).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION_FILE="$ROOT/VERSION"
if [[ ! -f "$VERSION_FILE" ]]; then
  echo "missing VERSION file" >&2
  exit 1
fi
VERSION="$(tr -d '[:space:]' < "$VERSION_FILE")"
if [[ ! "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z.-]+)?$ ]]; then
  echo "invalid VERSION: '$VERSION' (expected SemVer)" >&2
  exit 1
fi
echo "VERSION=$VERSION"
exit 0
