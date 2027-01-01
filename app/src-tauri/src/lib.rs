//! Mix and Paint's native core. The page does the painting logic; this side gives it what only the device has: Core ML for the
//! tube, swatch and palette models, and Vision for label text and the focus suggestion. Commands are thin: decode, call Swift, encode.

mod native;

use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde_json::{json, Value};
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

/// Where the compiled Core ML models are bundled.
fn models(app: &AppHandle) -> Result<PathBuf, String> {
  Ok(app.path().resource_dir().map_err(|e| e.to_string())?.join("models"))
}
/// Runs blocking native work off the async runtime's threads.
async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
  tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}
fn floats(b64: &str) -> Result<Vec<f32>, String> {
  let bytes = B64.decode(b64).map_err(|e| e.to_string())?;
  Ok(bytes.chunks_exact(4).map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]])).collect())
}

/// Hands a photo (base64 JPEG) to the native side under `slot`; later commands refer to it by that name.
#[tauri::command]
async fn set_image(slot: String, jpeg: String) -> Result<(), String> {
  blocking(move || native::set_image(&slot, &B64.decode(jpeg).map_err(|e| e.to_string())?)).await
}

/// Paint tubes in the photo: `[{ box: [x, y, w, h], score }]`, as fractions of the photo.
#[tauri::command]
async fn detect_tubes(app: AppHandle, slot: String) -> Result<Value, String> {
  let dir = models(&app)?;
  blocking(move || native::detect_tubes(&slot, &dir)).await
}

/// One tube's label text and swatch color: `{ lines, swatch, ms }`.
#[tauri::command]
async fn read_tube(app: AppHandle, slot: String, x: f64, y: f64, w: f64, h: f64) -> Result<Value, String> {
  let dir = models(&app)?;
  blocking(move || native::read_tube(&slot, &dir, x, y, w, h)).await
}

/// Where the eye goes: `{ mask (base64, w x h bytes of 0 or 255), kind }`, or null when Vision finds nothing useful.
#[tauri::command]
async fn suggest_focus(slot: String, w: usize, h: usize) -> Result<Option<Value>, String> {
  if w == 0 || h == 0 || w * h > 4_000_000 {
    return Err("focus: unreasonable size".into());
  }
  blocking(move || Ok(native::focus(&slot, w, h)?.map(|(mask, kind)| json!({ "mask": B64.encode(mask), "kind": kind })))).await
}

/// One call of the palette model: `{ add, stop, rows, units }`.
#[tauri::command]
async fn palette_net(app: AppHandle, tx: String, cx: String, m: usize, k: usize, rows: Vec<i32>) -> Result<Value, String> {
  let dir = models(&app)?;
  blocking(move || {
    let s = native::palette_net(&dir, &floats(&tx)?, &floats(&cx)?, m, k, &rows)?;
    Ok(json!({ "add": s.add, "stop": s.stop, "rows": s.rows, "units": s.units }))
  })
  .await
}

/// What this build can do: whether the native side exists (iOS and macOS), and the palette model's sizes (0 when unknown).
#[tauri::command]
async fn capabilities(app: AppHandle) -> Result<Value, String> {
  let dir = models(&app)?;
  blocking(move || {
    let (tubes, colors) = native::limits(&dir).unwrap_or((0, 0));
    Ok(json!({ "native": cfg!(any(target_os = "ios", target_os = "macos")), "tubes": tubes, "colors": colors }))
  })
  .await
}

/// Called once by the page when it has loaded: lets it draw edge to edge.
#[tauri::command]
fn page_ready() {
  native::edge_to_edge();
}

/// Saves the self-test's report (src/selftest.ts) in the app's Documents folder. It can write that one small file and nothing else.
#[tauri::command]
fn write_report(app: AppHandle, text: String) -> Result<(), String> {
  native::keep_awake(); // the self-test reports after every step; a locked screen would stall it
  if text.len() > 1_000_000 {
    return Err("write_report: too large".into());
  }
  let dir = app.path().document_dir().map_err(|e| e.to_string())?;
  std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
  std::fs::write(dir.join("selftest.json"), text).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .runtime(tauri_runtime_wry::Wry::default())
    // Fill the screen from the first frame, before the page asks: otherwise launch shows a band under the home indicator for a moment.
    .setup(|_| {
      native::edge_to_edge();
      Ok(())
    })
    // If iOS ends the page's process (it does under memory pressure), load the page again: otherwise the screen stays blank.
    .on_web_content_process_terminate(|webview, _| { let _ = webview.reload(); })
    .invoke_handler(tauri::generate_handler![set_image, detect_tubes, read_tube, suggest_focus, palette_net, page_ready, capabilities, write_report])
    .run(tauri::generate_context!())
    .expect("error while running Mix and Paint");
}
