#!/usr/bin/env bash
# Signed, notarized release of the TinyBench Mac app (TOOL-98): universal app + DMG in macos/build/.
# Needs the build keychain from scripts/signing-setup.py and the API key settings in
# ~/.tinybench-macos.env or ~/.sevenrack-ios.env. Run build-web.sh first.
set -euo pipefail
cd "$(dirname "$0")"
export PATH=$HOME/.cargo/bin:/opt/homebrew/bin:$PATH
ENVF=~/.tinybench-macos.env; [ -f "$ENVF" ] || ENVF=~/.sevenrack-ios.env
set -a; source "$ENVF"; set +a
KC=~/Library/Keychains/tinybench-build.keychain-db
security unlock-keychain -p "$(cat ~/.appstoreconnect/signing/tinybench-keychain.pass)" "$KC"
export APPLE_SIGNING_IDENTITY=$(security find-identity -v -p codesigning "$KC" | grep -o '"Developer ID Application[^"]*"' | head -1 | tr -d '"')
[ -n "$APPLE_SIGNING_IDENTITY" ] || { echo "release: no Developer ID identity (run scripts/signing-setup.py)"; exit 1; }
notarize() { xcrun notarytool submit "$1" --key "$ASC_KEY_PATH" --key-id "$ASC_KEY_ID" --issuer "$ASC_ISSUER_ID" --wait --timeout 30m | grep -E "status:|id:" | tail -2; }

rustup target add aarch64-apple-darwin x86_64-apple-darwin >/dev/null 2>&1
[ -d node_modules ] || npm install --no-audit --no-fund >/dev/null
npx tauri icon src-tauri/icons/app-icon.png -o src-tauri/icons >/dev/null 2>&1
npx tauri build --target universal-apple-darwin --bundles app 2>&1 | grep -E "Finished|Signing|error" | tail -4
VERSION=$(node -p "require('./src-tauri/tauri.conf.json').version")
APP=src-tauri/target/universal-apple-darwin/release/bundle/macos/TinyBench.app
codesign --verify --deep --strict "$APP"

echo "release: notarizing the app"
ditto -c -k --keepParent "$APP" build/TinyBench-app.zip
notarize build/TinyBench-app.zip; rm build/TinyBench-app.zip
xcrun stapler staple -q "$APP"

STAGE=build/dmg; rm -rf "$STAGE"; mkdir -p "$STAGE"
cp -R "$APP" "$STAGE/"; ln -s /Applications "$STAGE/Applications"
DMG=build/TinyBench-$VERSION.dmg; rm -f "$DMG"
hdiutil create -quiet -volname "TinyBench $VERSION" -srcfolder "$STAGE" -ov -format UDZO "$DMG"; rm -rf "$STAGE"
codesign -s "$APPLE_SIGNING_IDENTITY" --timestamp "$DMG"
echo "release: notarizing the DMG"
notarize "$DMG"
xcrun stapler staple -q "$DMG"
spctl -a -t open --context context:primary-signature -v "$DMG" 2>&1 | tail -1
spctl -a -t exec -v "$APP" 2>&1 | tail -1
du -h "$DMG"; shasum -a 256 "$DMG"
