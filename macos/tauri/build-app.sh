#!/usr/bin/env bash
# Builds macos/build/TinyBench-Tauri.app (unsigned, ad-hoc) from the built site.
set -euo pipefail
cd "$(dirname "$0")"
export PATH=$HOME/.cargo/bin:/opt/homebrew/bin:$PATH
[ -d node_modules ] || npm install --no-audit --no-fund >/dev/null
[ -f src-tauri/icons/icon.icns ] || npx tauri icon ../../public/icons/icon-512.png -o src-tauri/icons >/dev/null
npx tauri build --bundles app 2>&1 | grep -E "Finished|error|Error" | tail -3
rm -rf ../build/TinyBench-Tauri.app
cp -R src-tauri/target/release/bundle/macos/TinyBench-Tauri.app ../build/
du -sh ../build/TinyBench-Tauri.app | awk '{print "tauri app: " $1}'
