#!/usr/bin/env bash
# Builds the TinyBench site for the macOS app into macos/build/web: no service worker,
# no analytics (PUBLIC_TB_APP=1), plus the probe page at /macos-probe/ and the tool list
# for the menu bar menu (macos/build/tools.json).
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH=/opt/homebrew/bin:$PATH
[ -L node_modules/@pshetye/tools ] || npm ci --no-audit --no-fund   # workspace link (TOOL-140)
npx tools-assets public >/dev/null
rm -rf macos/build/web
PUBLIC_TB_APP=1 npx astro build --outDir macos/build/web >/dev/null
mkdir -p macos/build/web/macos-probe && cp macos/probe/index.html macos/build/web/macos-probe/index.html
# Tiny test model for the probe's on-device AI check (TOOL-106); not part of the site.
mkdir -p macos/build/web/models/test-double && cp packages/tools/playground/public/models/test-double/model.onnx macos/build/web/models/test-double/
node --experimental-strip-types macos/scripts/tools-json.mjs
du -sh macos/build/web | awk '{print "web: " $1}'
