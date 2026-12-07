#!/usr/bin/env bash
# Builds a universal (Apple Silicon + Intel) TinyBench.app and packs it into
# macos/build/TinyBench-<version>.dmg with an Applications shortcut.
# Ad-hoc signed: other Macs need "Open Anyway" once, until TOOL-98 adds Developer ID signing.
set -euo pipefail
cd "$(dirname "$0")"
export PATH=$HOME/.cargo/bin:/opt/homebrew/bin:$PATH
rustup target add aarch64-apple-darwin x86_64-apple-darwin >/dev/null 2>&1
[ -d node_modules ] || npm install --no-audit --no-fund >/dev/null
npx tauri icon src-tauri/icons/app-icon.png -o src-tauri/icons >/dev/null 2>&1
npx tauri build --target universal-apple-darwin --bundles app 2>&1 | grep -E "Finished|error" | tail -3
VERSION=$(node -p "require('./src-tauri/tauri.conf.json').version")
APP=src-tauri/target/universal-apple-darwin/release/bundle/macos/TinyBench.app
codesign --force --deep -s - "$APP"
STAGE=build/dmg; rm -rf "$STAGE"; mkdir -p "$STAGE"
cp -R "$APP" "$STAGE/"; ln -s /Applications "$STAGE/Applications"
DMG=build/TinyBench-$VERSION.dmg; rm -f "$DMG"
hdiutil create -quiet -volname "TinyBench $VERSION" -srcfolder "$STAGE" -ov -format UDZO "$DMG"
rm -rf "$STAGE"
lipo -archs "$APP/Contents/MacOS/tinybench"
du -h "$DMG"; shasum -a 256 "$DMG"
