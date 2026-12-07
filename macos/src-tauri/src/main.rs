// TinyBench for macOS (TOOL-97): the TinyBench site, bundled in the app, in a native shell.
//
// - Main window shows the site from macos/build/web (offline; no service worker, no analytics).
// - Menu bar icon lists every tool; ⌥Space (anywhere) brings the window up with search open.
// - Files opened from Finder ("Open With"), dropped on the Dock icon or picked with File > Open
//   land on the home page's drop area, which suggests tools for them.
// - Downloads go to ~/Downloads (never overwriting) with a "Show in Finder" notice.
// - Links to other sites open in the default browser.
// - Closing the window keeps TinyBench in the menu bar; ⌘Q quits.
//
// TB_PROBE=<file> writes a JSON report from the page (window.tbReport) to <file> and quits;
// TB_PROBE_START=<path> picks the first page (default /macos-probe/), TB_DOWNLOADS=<dir> the download folder.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::image::Image;
use tauri::menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::TrayIconBuilder;
use tauri::webview::{DownloadEvent, NewWindowResponse};
use tauri::{AppHandle, Manager, RunEvent, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent, Wry};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

const MAX_OPEN_BYTES: u64 = 512 * 1024 * 1024;
const TOOLS_JSON: &str = include_str!("../../build/tools.json");

#[derive(Deserialize)]
struct Catalog { categories: Vec<Category>, tools: Vec<ToolEntry> }
#[derive(Deserialize)]
struct Category { id: String, name: String }
#[derive(Deserialize)]
struct ToolEntry { slug: String, name: String, category: String }

#[derive(Default)]
struct Opened(Mutex<Vec<PathBuf>>);

#[derive(Serialize)]
struct OpenedFile { name: String, size: u64 }

fn main_window(app: &AppHandle) -> Option<WebviewWindow> { app.get_webview_window("main") }

fn show(app: &AppHandle) -> Option<WebviewWindow> {
  let w = main_window(app)?;
  let _ = w.unminimize();
  let _ = w.show();
  let _ = w.set_focus();
  Some(w)
}

/// Run a line of JavaScript in the main window, bringing it up first.
fn run(app: &AppHandle, js: &str) { if let Some(w) = show(app) { let _ = w.eval(js); } }

fn go(app: &AppHandle, path: &str) { run(app, &format!("location.href = {};", serde_json::to_string(path).unwrap())); }

fn open_external_url(url: &str) {
  if url.starts_with("http://") || url.starts_with("https://") || url.starts_with("mailto:") {
    let _ = std::process::Command::new("open").arg(url).spawn();
  }
}

fn downloads_dir(app: &AppHandle) -> PathBuf {
  std::env::var_os("TB_DOWNLOADS").map(PathBuf::from)
    .or_else(|| app.path().download_dir().ok())
    .unwrap_or_else(std::env::temp_dir)
}

/// ~/Downloads/name.ext, or name (1).ext, name (2).ext… if taken.
fn free_path(dir: &Path, name: &str) -> PathBuf {
  let first = dir.join(name);
  if !first.exists() { return first; }
  let p = Path::new(name);
  let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("download");
  let ext = p.extension().and_then(|s| s.to_str()).map(|e| format!(".{e}")).unwrap_or_default();
  (1..).map(|i| dir.join(format!("{stem} ({i}){ext}"))).find(|c| !c.exists()).unwrap()
}

fn queue_files(app: &AppHandle, paths: Vec<PathBuf>) {
  let files: Vec<PathBuf> = paths.into_iter().filter(|p| p.is_file()).collect();
  eprintln!("TinyBench: opened {:?}", files);
  if files.is_empty() { return; }
  *app.state::<Opened>().0.lock().unwrap() = files;
  // The page picks them up now, or when it finishes loading.
  run(app, "window.__tbCheckOpened?.();");
}

#[tauri::command]
fn opened_files(state: tauri::State<Opened>) -> Vec<OpenedFile> {
  state.0.lock().unwrap().iter().filter_map(|p| {
    let size = std::fs::metadata(p).ok()?.len();
    let name = p.file_name()?.to_string_lossy().into_owned();
    (size <= MAX_OPEN_BYTES).then_some(OpenedFile { name, size })
  }).collect()
}

#[tauri::command]
fn read_opened(state: tauri::State<Opened>, index: usize) -> Result<tauri::ipc::Response, String> {
  let list = state.0.lock().unwrap();
  let p = list.iter().filter(|p| std::fs::metadata(p).map(|m| m.len() <= MAX_OPEN_BYTES).unwrap_or(false)).nth(index)
    .ok_or("no such file")?;
  std::fs::read(p).map(tauri::ipc::Response::new).map_err(|e| e.to_string())
}

#[tauri::command]
fn clear_opened(state: tauri::State<Opened>) { state.0.lock().unwrap().clear(); }

#[tauri::command]
fn open_external(url: String) { open_external_url(&url); }

/// "Show in Finder", only for files in the download folder.
#[tauri::command]
fn reveal(app: AppHandle, path: String) {
  let p = PathBuf::from(&path);
  if p.starts_with(downloads_dir(&app)) && p.exists() {
    let _ = std::process::Command::new("open").arg("-R").arg(p).spawn();
  }
}

#[tauri::command]
fn probe_result(app: AppHandle, json: String) {
  let Ok(out) = std::env::var("TB_PROBE") else { return };
  let pid = std::process::id().to_string();
  let rss = std::process::Command::new("ps").args(["-o", "rss=", "-p", &pid]).output()
    .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string()).unwrap_or_default();
  let report = format!("{{\"shell\":\"tauri\",\"appRSSkB\":{},\"results\":{}}}", if rss.is_empty() { "-1" } else { &rss }, json);
  let _ = std::fs::write(out, report);
  let h = app.clone();
  std::thread::spawn(move || { std::thread::sleep(std::time::Duration::from_secs(1)); h.exit(0); });
}

fn app_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
  let item = |id: &str, text: &str, accel: Option<&str>| MenuItem::with_id(app, id, text, true, accel);
  let about = AboutMetadata {
    name: Some("TinyBench".into()),
    copyright: Some("Made by Prathamesh Shetye".into()),
    website: Some("https://tinybench.tools".into()),
    website_label: Some("tinybench.tools".into()),
    ..Default::default()
  };
  Menu::with_items(app, &[
    &Submenu::with_items(app, "TinyBench", true, &[
      &PredefinedMenuItem::about(app, Some("About TinyBench"), Some(about))?,
      &PredefinedMenuItem::separator(app)?,
      &item("settings", "Settings…", Some("CmdOrCtrl+,"))?,
      &PredefinedMenuItem::separator(app)?,
      &PredefinedMenuItem::services(app, None)?,
      &PredefinedMenuItem::separator(app)?,
      &PredefinedMenuItem::hide(app, None)?,
      &PredefinedMenuItem::hide_others(app, None)?,
      &PredefinedMenuItem::show_all(app, None)?,
      &PredefinedMenuItem::separator(app)?,
      &PredefinedMenuItem::quit(app, Some("Quit TinyBench"))?,
    ])?,
    &Submenu::with_items(app, "File", true, &[
      &item("open-file", "Open File…", Some("CmdOrCtrl+O"))?,
      &item("find", "Find a Tool…", Some("CmdOrCtrl+K"))?,
      &PredefinedMenuItem::separator(app)?,
      &PredefinedMenuItem::close_window(app, None)?,
    ])?,
    &Submenu::with_items(app, "Edit", true, &[
      &PredefinedMenuItem::undo(app, None)?,
      &PredefinedMenuItem::redo(app, None)?,
      &PredefinedMenuItem::separator(app)?,
      &PredefinedMenuItem::cut(app, None)?,
      &PredefinedMenuItem::copy(app, None)?,
      &PredefinedMenuItem::paste(app, None)?,
      &PredefinedMenuItem::select_all(app, None)?,
    ])?,
    &Submenu::with_items(app, "View", true, &[
      &item("home", "Home", Some("CmdOrCtrl+Shift+H"))?,
      &item("back", "Back", Some("CmdOrCtrl+["))?,
      &item("forward", "Forward", Some("CmdOrCtrl+]"))?,
      &PredefinedMenuItem::separator(app)?,
      &item("reload", "Reload", Some("CmdOrCtrl+R"))?,
      &PredefinedMenuItem::fullscreen(app, None)?,
    ])?,
    &Submenu::with_items(app, "Window", true, &[
      &PredefinedMenuItem::minimize(app, None)?,
      &PredefinedMenuItem::maximize(app, Some("Zoom"))?,
    ])?,
    &Submenu::with_items(app, "Help", true, &[
      &item("web", "TinyBench on the Web", None)?,
      &item("privacy", "Privacy", None)?,
    ])?,
  ])
}

fn tray_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
  let catalog: Catalog = serde_json::from_str(TOOLS_JSON).expect("tools.json");
  let menu = Menu::with_items(app, &[
    &MenuItem::with_id(app, "find", "Find a Tool…", true, Some("Alt+Space"))?,
    &MenuItem::with_id(app, "open-file", "Open File…", true, None::<&str>)?,
    &PredefinedMenuItem::separator(app)?,
  ])?;
  for c in &catalog.categories {
    let sub = Submenu::with_id(app, format!("cat:{}", c.id), &c.name, true)?;
    for t in catalog.tools.iter().filter(|t| t.category == c.id) {
      sub.append(&MenuItem::with_id(app, format!("tool:{}", t.slug), &t.name, true, None::<&str>)?)?;
    }
    menu.append(&sub)?;
  }
  menu.append(&PredefinedMenuItem::separator(app)?)?;
  menu.append(&MenuItem::with_id(app, "show", "Open TinyBench", true, None::<&str>)?)?;
  menu.append(&PredefinedMenuItem::quit(app, Some("Quit TinyBench"))?)?;
  Ok(menu)
}

fn on_menu(app: &AppHandle, id: &str) {
  match id {
    "find" => run(app, "window.dispatchEvent(new Event('tb:search'));"),
    "open-file" => {
      let h = app.clone();
      let mut dialog = app.dialog().file().set_title("Open in TinyBench");
      if let Some(w) = show(app) { dialog = dialog.set_parent(&w); }
      dialog.pick_files(move |picked| {
        let paths = picked.unwrap_or_default().into_iter().filter_map(|f| f.into_path().ok()).collect();
        queue_files(&h, paths);
      });
    }
    "show" => { show(app); }
    "home" => go(app, "/"),
    "settings" => go(app, "/settings/"),
    "privacy" => go(app, "/privacy/"),
    "back" => run(app, "history.back();"),
    "forward" => run(app, "history.forward();"),
    "reload" => run(app, "location.reload();"),
    "web" => open_external_url("https://tinybench.tools/"),
    _ => if let Some(slug) = id.strip_prefix("tool:") { go(app, &format!("/tools/{slug}/")) },
  }
}

fn create_main(app: &AppHandle) -> tauri::Result<()> {
  let probe = std::env::var("TB_PROBE").is_ok();
  let start = std::env::var("TB_PROBE_START").ok().filter(|_| probe).unwrap_or_else(|| if probe { "/macos-probe/".into() } else { "/".into() });
  let mut init = String::new();
  if probe { init.push_str("window.__tbProbe = true;\n"); }
  init.push_str(include_str!("app.js"));
  let last = std::sync::Arc::new(Mutex::new(None::<PathBuf>));
  WebviewWindowBuilder::new(app, "main", WebviewUrl::App(start.trim_start_matches('/').into()))
    .title("TinyBench")
    .inner_size(1280.0, 860.0)
    .min_inner_size(420.0, 480.0)
    .initialization_script(&init)
    .on_navigation(|url| {
      if matches!(url.scheme(), "tauri" | "about" | "blob" | "data") || url.host_str() == Some("localhost") { return true; }
      open_external_url(url.as_str());
      false
    })
    .on_new_window(|url, _| { open_external_url(url.as_str()); NewWindowResponse::Deny })
    .on_download(move |webview, event| {
      match event {
        DownloadEvent::Requested { destination, .. } => {
          let name = destination.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| "download".into());
          let dir = downloads_dir(webview.app_handle());
          let path = free_path(&dir, &name);
          *destination = path.clone();
          *last.lock().unwrap() = Some(path);
        }
        DownloadEvent::Finished { success, .. } => {
          let path = last.lock().unwrap().take();
          let msg = match (&path, success) {
            (Some(p), true) => format!("window.__tbToast?.({}, {});",
              serde_json::to_string(&format!("Saved {} to Downloads.", p.file_name().unwrap_or_default().to_string_lossy())).unwrap(),
              serde_json::to_string(&p.to_string_lossy()).unwrap()),
            _ => "window.__tbToast?.('The download did not finish.');".into(),
          };
          let _ = webview.eval(&msg);
        }
        _ => {}
      }
      true
    })
    .build()?;
  Ok(())
}

fn main() {
  let app = tauri::Builder::default()
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_window_state::Builder::default().build())
    .plugin(tauri_plugin_global_shortcut::Builder::new()
      .with_handler(|app, _shortcut, event| {
        if event.state() == ShortcutState::Pressed { on_menu(app, "find"); }
      })
      .build())
    .manage(Opened::default())
    .invoke_handler(tauri::generate_handler![opened_files, read_opened, clear_opened, open_external, reveal, probe_result])
    .on_menu_event(|app, event| on_menu(app, event.id().as_ref()))
    .setup(|app| {
      let handle = app.handle();
      app.set_menu(app_menu(handle)?)?;
      TrayIconBuilder::with_id("tray")
        .tooltip("TinyBench")
        .icon_templated(Image::from_bytes(include_bytes!("../icons/tray.png"))?)
        .menu(&tray_menu(handle)?)
        .show_menu_on_left_click(true)
        .build(app)?;
      if let Err(e) = app.global_shortcut().register(Shortcut::new(Some(Modifiers::ALT), Code::Space)) {
        eprintln!("TinyBench: could not register ⌥Space ({e}); it is probably used by another app.");
      }
      create_main(handle)?;
      Ok(())
    })
    .on_window_event(|window, event| {
      // Closing the window keeps the app in the menu bar.
      if let WindowEvent::CloseRequested { api, .. } = event {
        if window.label() == "main" && std::env::var("TB_PROBE").is_err() { api.prevent_close(); let _ = window.hide(); }
      }
    })
    .build(tauri::generate_context!())
    .expect("error while building TinyBench");

  app.run(|app, event| match event {
    RunEvent::Opened { urls } => {
      let paths = urls.into_iter().filter_map(|u| u.to_file_path().ok()).collect();
      queue_files(app, paths);
    }
    RunEvent::Reopen { has_visible_windows: false, .. } => { show(app); }
    _ => {}
  });
}
