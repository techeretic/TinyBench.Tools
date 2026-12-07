// TOOL-96 spike, prototype A (Swift + WKWebView).
// Serves the site bundled in Contents/Resources/web through a custom URL scheme
// (tinybench://app/...), so it works offline and nothing is fetched from the network.
// File inputs use a native open panel; downloads use a native save panel.
// TB_PROBE=<file> opens /macos-probe/, writes its JSON results (plus memory) to <file>, and quits.
import AppKit
import UniformTypeIdentifiers
import WebKit

let scheme = "tinybench"
let webRoot = Bundle.main.resourceURL!.appendingPathComponent("web")

final class SiteSchemeHandler: NSObject, WKURLSchemeHandler {
  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    guard let url = task.request.url else { return }
    var path = url.path.isEmpty ? "/" : url.path
    if path.hasSuffix("/") { path += "index.html" }
    var file = webRoot.appendingPathComponent(String(path.dropFirst()))
    var isDir: ObjCBool = false
    if FileManager.default.fileExists(atPath: file.path, isDirectory: &isDir), isDir.boolValue {
      file = file.appendingPathComponent("index.html")
    }
    guard file.standardizedFileURL.path.hasPrefix(webRoot.standardizedFileURL.path),
          let data = try? Data(contentsOf: file) else {
      let notFound = (try? Data(contentsOf: webRoot.appendingPathComponent("404.html"))) ?? Data()
      task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": "text/html"])!)
      task.didReceive(notFound); task.didFinish(); return
    }
    let mime = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
    let headers = ["Content-Type": file.pathExtension == "js" || file.pathExtension == "mjs" ? "text/javascript" : mime,
                   "Content-Length": String(data.count)]
    task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
    task.didReceive(data)
    task.didFinish()
  }
  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

final class Controller: NSObject, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate, WKScriptMessageHandler {
  let window: NSWindow
  let web: WKWebView
  let probeOut = ProcessInfo.processInfo.environment["TB_PROBE"]

  override init() {
    let config = WKWebViewConfiguration()
    config.setURLSchemeHandler(SiteSchemeHandler(), forURLScheme: scheme)
    config.preferences.isElementFullscreenEnabled = true
    web = WKWebView(frame: .zero, configuration: config)
    window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 860),
                      styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
    super.init()
    config.userContentController.add(self, name: "probe")
    config.userContentController.addUserScript(WKUserScript(
      source: "window.tbReport = (j) => window.webkit.messageHandlers.probe.postMessage(j);",
      injectionTime: .atDocumentStart, forMainFrameOnly: true))
    web.uiDelegate = self
    web.navigationDelegate = self
    web.isInspectable = true
    window.title = "TinyBench"
    window.contentView = web
    window.center()
    window.setFrameAutosaveName("TinyBenchMain")
    window.makeKeyAndOrderFront(nil)
    let start = probeOut != nil ? "/macos-probe/" : "/"
    web.load(URLRequest(url: URL(string: "\(scheme)://app\(start)")!))
  }

  // <input type=file>
  func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
               initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
    let panel = NSOpenPanel()
    panel.allowsMultipleSelection = parameters.allowsMultipleSelection
    panel.canChooseDirectories = parameters.allowsDirectories
    panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
  }

  // Links: the site's own pages stay here; everything else opens in the default browser.
  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
               decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    if action.shouldPerformDownload { decisionHandler(.download); return }
    if let url = action.request.url, url.scheme != scheme, url.scheme != "blob", url.scheme != "data", url.scheme != "about" {
      NSWorkspace.shared.open(url); decisionHandler(.cancel); return
    }
    decisionHandler(.allow)
  }
  func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
               decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
    decisionHandler(response.canShowMIMEType ? .allow : .download)
  }
  func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
  func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

  // Downloads (<a download> with blob: URLs): ask where to save.
  func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
    let panel = NSSavePanel()
    panel.nameFieldStringValue = suggestedFilename
    panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.url : nil) }
  }

  // Open windows from window.open / target=_blank in the browser.
  func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
               for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
    if let url = action.request.url { NSWorkspace.shared.open(url) }
    return nil
  }

  // Probe results.
  func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage) {
    guard let out = probeOut, let json = message.body as? String else { return }
    let report = "{\"shell\":\"swift-wkwebview\",\"appRSSkB\":\(residentKB()),\"results\":\(json)}"
    try? report.write(toFile: out, atomically: true, encoding: .utf8)
    DispatchQueue.main.asyncAfter(deadline: .now() + 1) { NSApp.terminate(nil) }
  }
}

func residentKB() -> Int {
  var info = mach_task_basic_info()
  var count = mach_msg_type_number_t(MemoryLayout<mach_task_basic_info>.size) / 4
  let kr = withUnsafeMutablePointer(to: &info) { $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
    task_info(mach_task_self_, task_flavor_t(MACH_TASK_BASIC_INFO), $0, &count) } }
  return kr == KERN_SUCCESS ? Int(info.resident_size / 1024) : -1
}

final class AppDelegate: NSObject, NSApplicationDelegate {
  var controller: Controller?
  func applicationDidFinishLaunching(_ n: Notification) {
    let menu = NSMenu()
    let appItem = NSMenuItem(); menu.addItem(appItem)
    let appMenu = NSMenu(); appItem.submenu = appMenu
    appMenu.addItem(withTitle: "Quit TinyBench", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    let editItem = NSMenuItem(); menu.addItem(editItem)
    let edit = NSMenu(title: "Edit"); editItem.submenu = edit
    for (t, s, k) in [("Cut", "cut:", "x"), ("Copy", "copy:", "c"), ("Paste", "paste:", "v"), ("Select All", "selectAll:", "a"), ("Undo", "undo:", "z")] {
      edit.addItem(withTitle: t, action: Selector(s), keyEquivalent: k)
    }
    NSApp.mainMenu = menu
    controller = Controller()
    NSApp.activate()
  }
  func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
