# TOOL-96 spike: Swift/WKWebView vs Tauri 2

> **Decided (TOOL-104, 2026-12-07): Tauri 2.** The Swift prototype was removed after the decision; this page keeps the comparison.

Both prototypes were built and measured on the Mac build host (Apple Silicon, macOS 27.2.1, Xcode 27.2) on 2026-12-07. Both ship the TinyBench site inside the app: it works offline, with no network calls, no service worker and no analytics (`PUBLIC_TB_APP=1`). Both use the system WebKit, so the tools behave the same in both.

## Measured

| | Swift + WKWebView | Tauri 2 |
|---|---|---|
| App size | 44 MB (site as loose files) | **26 MB** (site compressed into the binary) |
| Shell code | ~180 lines Swift | ~50 lines Rust + config |
| Clean build | ~4 s (Xcode only) | ~60 s first time (Rust + npm CLI), seconds after |
| Memory, probe page + 4 tools | app 96 MB + WebKit 153 MB | app 110 MB + WebKit 155 MB |
| Secure context (WebCrypto etc.) | yes (`tinybench://app`) | yes (`tauri://localhost`) |
| WebAssembly incl. streaming, module workers, IndexedDB, OffscreenCanvas, CompressionStream | all yes | all yes |
| MediaRecorder / camera / mic / screen capture | yes | yes, once Info.plist declares camera and mic use |
| Clipboard without a click | no (same as Safari; tools copy on click) | no |
| `showSaveFilePicker` | no (WebKit has none; tools fall back to downloads) | no |
| Real tools (JSON Formatter, Hash Generator, Merge PDF, QR Code) | load in 0.4–1.0 s | load in 0.4–1.1 s |
| `<input type=file>` | native open panel | native open panel |
| Downloads | native **save panel** | straight to ~/Downloads (a save panel needs the dialog plugin) |

## What it means for TOOL-97 (app shell)

| Feature | Swift | Tauri |
|---|---|---|
| Menu bar extra, global hotkey | AppKit `NSStatusItem`, `RegisterEventHotKey` | `tray` + `global-shortcut` plugins |
| Drop files on the Dock icon → right tool | `application(_:open:)` + the site's hand-off | `RunEvent::Opened` + the hand-off |
| Auto-update | Sparkle (add a dependency) | built-in updater plugin |
| Signing + notarization | `codesign` + `notarytool` script | built into `tauri build` via env vars |
| **Finder Quick Actions / Share extension** (e.g. right-click a PDF → Compress) | **yes**: app extensions are native | hard: needs a separate Swift extension target |
| Windows / Linux later | no | **yes**, same code |

## Recommendation

**Tauri**, unless Finder integration matters most.
- Same capabilities and speed, a smaller download (26 vs 44 MB), and less shell code to own.
- The updater, signing and notarization come built in.
- It's a free path to Windows and Linux later.

Choose **Swift** if right-clicking files in Finder ("Compress PDF", "Convert image") is a headline feature. App extensions are first-class there and awkward in Tauri.
