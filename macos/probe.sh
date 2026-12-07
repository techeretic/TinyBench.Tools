#!/usr/bin/env bash
# Runs each built prototype in probe mode and prints its report (TOOL-96).
set -uo pipefail
cd "$(dirname "$0")/build"
for app in TinyBench-Swift TinyBench-Tauri; do
  [ -d "$app.app" ] || { echo "$app: not built"; continue; }
  exe=$(ls "$app.app/Contents/MacOS/" | head -1)
  out="$PWD/probe-$app.json"; rm -f "$out"
  start=$(date +%s)
  TB_PROBE="$out" "./$app.app/Contents/MacOS/$exe" >/dev/null 2>&1 &
  pid=$!
  for _ in $(seq 1 90); do [ -s "$out" ] && break; sleep 1; done
  # WKWebView runs pages in separate WebKit processes; add theirs (started after the app).
  web=$(ps -axo rss=,etime=,comm= | awk '/com.apple.WebKit/ && $2 !~ /-|:..:/ {s+=$1} END {print s+0}')
  sleep 2; kill $pid 2>/dev/null
  echo "== $app ($(( $(date +%s) - start ))s, app bundle $(du -sh "$app.app" | cut -f1), WebKit processes ~${web} kB)"
  cat "$out" 2>/dev/null || echo "(no report)"
  echo
done
