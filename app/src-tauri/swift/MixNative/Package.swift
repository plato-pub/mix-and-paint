// swift-tools-version:5.9
// The app's native half: Core ML and Vision behind a C ABI that the Rust core calls. Compiled by Xcode into the iOS app
// (gen/apple/project.yml lists this folder) and by SwiftPM for the macOS build (build.rs).
import PackageDescription

let package = Package(
  name: "MixNative",
  platforms: [.iOS(.v16), .macOS(.v14)],
  products: [.library(name: "MixNative", type: .static, targets: ["MixNative"])],
  targets: [
    .target(name: "MixNative", path: "Sources/MixNative"),
    .testTarget(name: "MixNativeTests", dependencies: ["MixNative"])
  ]
)
