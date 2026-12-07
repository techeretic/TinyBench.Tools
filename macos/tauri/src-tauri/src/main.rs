// TOOL-96 spike, prototype B (Tauri 2 + the system WKWebView).
// The site from macos/build/web is embedded in the binary and served on tauri://localhost.
// Downloads go straight to ~/Downloads (no save panel without the dialog plugin).
// TB_PROBE=<file> opens /macos-probe/, writes its JSON results (plus memory) to <file>, and quits.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use tauri::{webview::DownloadEvent, AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

#[tauri::command]
fn probe_result(app: AppHandle, json: String) {
  if let Ok(out) = std::env::var("TB_PROBE") {
    let pid = std::process::id().to_string();
    let rss = std::process::Command::new("ps").args(["-o", "rss=", "-p", &pid]).output()
      .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string()).unwrap_or_default();
    let report = format!("{{\"shell\":\"tauri\",\"appRSSkB\":{},\"results\":{}}}", if rss.is_empty() { "-1".into() } else { rss }, json);
    let _ = std::fs::write(out, report);
    let h = app.clone();
    std::thread::spawn(move || { std::thread::sleep(std::time::Duration::from_secs(1)); h.exit(0); });
  }
}

fn main() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![probe_result])
    .setup(|app| {
      let start = if std::env::var("TB_PROBE").is_ok() { "macos-probe/" } else { "" };
      let downloads = app.path().download_dir().ok();
      WebviewWindowBuilder::new(app, "main", WebviewUrl::App(start.into()))
        .title("TinyBench")
        .inner_size(1280.0, 860.0)
        .initialization_script("window.tbReport = (j) => window.__TAURI_INTERNALS__.invoke('probe_result', { json: j });")
        .on_download(move |_, event| {
          if let DownloadEvent::Requested { destination, .. } = event {
            if let (Some(dir), Some(name)) = (downloads.clone(), destination.file_name().map(|n| n.to_owned())) { *destination = dir.join(name); }
          }
          true
        })
        .build()?;
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
