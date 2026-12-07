#!/usr/bin/env bash
# Builds the TinyBench site for the macOS app into macos/build/web: no service worker,
# no analytics (PUBLIC_TB_APP=1), plus the spike's probe page at /macos-probe/.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH=/opt/homebrew/bin:$PATH
[ -d node_modules ] || npm ci --no-audit --no-fund
npx tools-assets public >/dev/null
rm -rf macos/build/web
PUBLIC_TB_APP=1 npx astro build --outDir macos/build/web >/dev/null
mkdir -p macos/build/web/macos-probe && cp macos/probe/index.html macos/build/web/macos-probe/index.html
du -sh macos/build/web | awk '{print "web: " $1}'
