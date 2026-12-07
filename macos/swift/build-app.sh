#!/usr/bin/env bash
# Builds macos/build/TinyBench-Swift.app from the Swift package and the built site (unsigned).
set -euo pipefail
cd "$(dirname "$0")"
swift build -c release --arch arm64 2>&1 | tail -1
APP=../build/TinyBench-Swift.app
rm -rf "$APP"; mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$(swift build -c release --arch arm64 --show-bin-path)/TinyBench" "$APP/Contents/MacOS/TinyBench"
cp -R ../build/web "$APP/Contents/Resources/web"
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>TinyBench</string>
  <key>CFBundleIdentifier</key><string>tools.tinybench.spike.swift</string>
  <key>CFBundleExecutable</key><string>TinyBench</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>0.0.1</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSCameraUsageDescription</key><string>Only used by tools you open that record video, like the screen recorder.</string>
  <key>NSMicrophoneUsageDescription</key><string>Only used by tools you open that record audio, like the voice recorder.</string>
</dict></plist>
PLIST
codesign --force --deep -s - "$APP" 2>/dev/null   # ad-hoc signature so it runs locally
du -sh "$APP" | awk '{print "swift app: " $1}'
