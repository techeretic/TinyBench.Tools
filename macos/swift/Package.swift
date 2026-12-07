// swift-tools-version:6.0
// TOOL-96 spike, prototype A: AppKit window + WKWebView showing the bundled site.
import PackageDescription

let package = Package(
  name: "TinyBench",
  platforms: [.macOS(.v14)],
  targets: [.executableTarget(name: "TinyBench", path: "Sources/TinyBench")],
  swiftLanguageModes: [.v5]
)
