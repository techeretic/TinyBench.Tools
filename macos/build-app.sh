#!/usr/bin/env bash
# Builds macos/build/TinyBench.app from macos/build/web (run build-web.sh first).
# Ad-hoc signed for now; Developer ID signing and notarization come with TOOL-98.
set -euo pipefail
cd "$(dirname "$0")"
export PATH=$HOME/.cargo/bin:/opt/homebrew/bin:$PATH
[ -d node_modules ] || npm install --no-audit --no-fund >/dev/null
npx tauri icon src-tauri/icons/app-icon.png -o src-tauri/icons >/dev/null 2>&1
npx tauri build --bundles app 2>&1 | grep -E "Finished|error|warning: unused" | tail -5
rm -rf build/TinyBench.app
cp -R src-tauri/target/release/bundle/macos/TinyBench.app build/
du -sh build/TinyBench.app | awk '{print "app: " $1}'
