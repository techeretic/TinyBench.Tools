# TinyBench for macOS

Native app for the TinyBench tools (Jira epic TOOL-76). This folder is the **TOOL-96 spike**:
two throwaway prototypes that run the same bundled site, so we can pick a shell.

| | Prototype A: Swift + WKWebView (`swift/`) | Prototype B: Tauri 2 (`tauri/`) |
|---|---|---|
| Language | Swift (AppKit), ~180 lines | Rust, ~50 lines + config |
| Web engine | System WebKit (WKWebView) | System WebKit (WKWebView via wry) |
| How the site is served | Custom scheme `tinybench://app/` from `Contents/Resources/web` | `tauri://localhost/`, files embedded in the binary |

Results are in [SPIKE.md](SPIKE.md).

## Build and run (on the Mac)

```sh
./macos/build-web.sh          # site for the app (PUBLIC_TB_APP=1: no service worker, no analytics) → macos/build/web
./macos/swift/build-app.sh    # → macos/build/TinyBench-Swift.app (ad-hoc signed)
./macos/tauri/build-app.sh    # → macos/build/TinyBench-Tauri.app (needs Rust: rustup)
./macos/probe.sh              # runs both against /macos-probe/ and prints the API checks
open macos/build/TinyBench-Swift.app
```

`/macos-probe/` (`probe/index.html`) checks the Web APIs the tools rely on (secure context,
WebCrypto, WebAssembly incl. streaming, module workers, IndexedDB, OffscreenCanvas,
MediaRecorder, media capture, clipboard…) and loads four real tools.
