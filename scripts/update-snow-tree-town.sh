#!/usr/bin/env bash
# christmas_town 저장소를 빌드해서 포털의 games/snow-tree-town 으로 복사해요.
set -euo pipefail
cd "$(dirname "$0")/.."
SRC="${1:-../christmas_town}"
(cd "$SRC" && npm ci && npm run build)
mkdir -p games/snow-tree-town
cp "$SRC/dist/index.html" games/snow-tree-town/index.html
echo "updated games/snow-tree-town/index.html"
