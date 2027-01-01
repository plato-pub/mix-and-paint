fn main() {
  match std::env::var("CARGO_CFG_TARGET_OS").as_deref() {
    // iOS: Xcode compiles the Swift bridge (swift/MixNative) into the app target; its `@_cdecl` symbols resolve when Xcode links
    // the Rust static library. Cargo also links a cdylib (unused on iOS) that cannot see them.
    Ok("ios") => println!("cargo:rustc-cdylib-link-arg=-Wl,-undefined,dynamic_lookup"),
    // macOS: build the same Swift package with SwiftPM and link it statically.
    Ok("macos") => {
      swift_rs::SwiftLinker::new("14.0").with_package("MixNative", "swift/MixNative").link();
      println!("cargo:rerun-if-changed=swift/MixNative/Sources");
    }
    _ => {}
  }
  tauri_build::build()
}
