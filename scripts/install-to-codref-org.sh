#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SITE="${CODREF_ORG_ROOT:-$(cd "$ROOT/../../codref-org" && pwd)}"
TARGET="$SITE/static/scripts/wc-ghost"

if [[ ! -d "$SITE/static/scripts" ]]; then
  echo "Codref site scripts directory not found: $SITE/static/scripts" >&2
  echo "Set CODREF_ORG_ROOT to the Hugo site checkout." >&2
  exit 1
fi

cd "$ROOT"
npm run build

if [[ ! -f "$ROOT/dist/wc-ghost.js" ]]; then
  echo "Build did not produce dist/wc-ghost.js" >&2
  exit 1
fi

rm -rf "$TARGET"
mkdir -p "$TARGET"
cp "$ROOT"/dist/*.js "$TARGET/"
echo "Installed $(ls "$TARGET" | wc -l) file(s) into $TARGET"
