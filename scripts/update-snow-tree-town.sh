#!/usr/bin/env bash
# projects/snow-tree-town 을 빌드해서 사이트의 games/snow-tree-town 으로 복사해요.
# (main 에 푸시하면 GitHub Actions 가 같은 일을 자동으로 해요. 이 스크립트는 로컬에서 미리 볼 때 써요.)
set -euo pipefail
cd "$(dirname "$0")/.."
SRC="${1:-projects/snow-tree-town}"
(cd "$SRC" && npm ci && npm run build)
mkdir -p games/snow-tree-town
cp "$SRC/dist/index.html" games/snow-tree-town/index.html
echo "updated games/snow-tree-town/index.html"
