# TinyBench for macOS

The TinyBench tools as a native Mac app, built with [Tauri 2](https://tauri.app) (Jira epic TOOL-76).
The whole site ships inside the app, so every tool works offline. The app build has no service
worker and no analytics (`PUBLIC_TB_APP=1`). Why Tauri: see [SPIKE.md](SPIKE.md) (TOOL-96, TOOL-104).

## What the app adds

- **Menu bar icon** with every tool, grouped by category, plus "Find a Tool…" and "Open File…".
- **⌥Space anywhere** brings TinyBench up with the tool search open.
- **Open files from Finder**: drop them on the Dock icon, use "Open With → TinyBench", or press ⌘O.
  They land on the home page's drop area, which suggests the tools that take them.
- **Downloads** go to ~/Downloads, never overwriting a file, with a "Show in Finder" notice.
- **Menus**: Settings (⌘,), Home (⇧⌘H), Back/Forward (⌘[ / ⌘]), Reload (⌘R), Full Screen.
- Links to other sites open in your browser. The window remembers its size and position.
  Closing it keeps TinyBench in the menu bar; ⌘Q quits.

## Build, test and run (on a Mac)

Needs Node and Rust (`rustup`).

```sh
./macos/build-web.sh    # site for the app → macos/build/web (+ tools.json for the menu)
./macos/build-app.sh    # → macos/build/TinyBench.app (ad-hoc signed until TOOL-98)
./macos/test-app.sh     # Web API probe, 4 tools, a download, opening a PDF (cold and running)
open macos/build/TinyBench.app
```

## Files

| Path | What |
|---|---|
| `src-tauri/src/main.rs` | The shell: window, menus, menu bar icon, hotkey, file open, downloads |
| `src-tauri/src/app.js` | Added to every page: notices, outside links, hand-off of opened files |
| `src-tauri/Info.plist` | Camera/mic reasons; accepts any file from Finder and the Dock |
| `src-tauri/icons/` | `app-icon.png` (source of the app icons) and `tray.png` (menu bar) |
| `probe/index.html` | Test page at `/macos-probe/` used by `test-app.sh` |
| `scripts/tools-json.mjs` | Tool list for the menu bar menu |

Signing, notarization, the DMG and auto-update are TOOL-98.
