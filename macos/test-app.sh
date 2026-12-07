#!/usr/bin/env bash
# Checks the built app on this Mac: Web APIs + 4 tools + a download (probe page), then
# opening a PDF the way Finder does. Writes nothing outside macos/build/.
set -uo pipefail
cd "$(dirname "$0")/build"
APP="$PWD/TinyBench.app"; EXE="$APP/Contents/MacOS/tinybench"
DL="$PWD/probe-downloads"; rm -rf "$DL"; mkdir -p "$DL"

out="$PWD/probe-apis.json"; rm -f "$out"
TB_PROBE="$out" TB_DOWNLOADS="$DL" "$EXE" >/dev/null 2>&1 & pid=$!
for _ in $(seq 1 90); do [ -s "$out" ] && break; sleep 1; done; sleep 2; kill $pid 2>/dev/null
echo "== probe"; cat "$out" 2>/dev/null || echo "(no report)"; echo
echo "== download folder: $(ls "$DL")"

out="$PWD/probe-open.json"; rm -f "$out"
cp ../../tests/fixtures/alpha.pdf "$PWD/alpha.pdf"
open -n -a "$APP" --stderr "$PWD/open.log" --env TB_PROBE="$out" --env TB_PROBE_START=/ "$PWD/alpha.pdf"
for _ in $(seq 1 60); do [ -s "$out" ] && break; sleep 1; done
echo "== open file"; cat "$out" 2>/dev/null || { echo "(no report)"; cat "$PWD/open.log"; }; echo
pkill -f "$EXE" 2>/dev/null; sleep 1

# Already running, on another page: the file still lands on the home page.
out="$PWD/probe-open-warm.json"; rm -f "$out"
open -n -a "$APP" --stderr "$PWD/open-warm.log" --env TB_PROBE="$out" --env TB_PROBE_START=/privacy/
sleep 4; open -a "$APP" "$PWD/alpha.pdf"
for _ in $(seq 1 60); do [ -s "$out" ] && break; sleep 1; done
echo "== open file (running)"; cat "$out" 2>/dev/null || { echo "(no report)"; cat "$PWD/open-warm.log"; }; echo
grep -h "could not register" "$PWD"/open*.log 2>/dev/null
pkill -f "$EXE" 2>/dev/null; true
