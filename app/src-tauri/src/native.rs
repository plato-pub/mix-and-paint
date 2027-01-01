//! The Swift bridge (swift/MixNative): Core ML and Vision on iOS and macOS. Elsewhere every call says it is unavailable, and the
//! page falls back to its own JavaScript (typed paint search, a rule-based focus, the palette network in JavaScript).

#[cfg(any(target_os = "ios", target_os = "macos"))]
mod ffi {
  use std::ffi::c_char;
  unsafe extern "C" {
    pub fn mix_set_image(slot: *const c_char, bytes: *const u8, len: usize) -> i32;
    pub fn mix_detect_tubes(slot: *const c_char, models: *const c_char) -> *mut c_char;
    pub fn mix_read_tube(slot: *const c_char, models: *const c_char, x: f64, y: f64, w: f64, h: f64) -> *mut c_char;
    pub fn mix_focus(slot: *const c_char, w: i32, h: i32, out: *mut u8) -> i32;
    pub fn mix_palette_net(models: *const c_char, tx: *const f32, cx: *const f32, m: i32, k: i32, rows: *const i32, nrows: i32, out: *mut f32) -> i32;
    pub fn mix_net_units() -> *mut c_char;
    pub fn mix_net_limits(models: *const c_char, tubes: *mut i32, colors: *mut i32) -> i32;
    pub fn mix_edge_to_edge();
    pub fn mix_keep_awake();
    pub fn free(ptr: *mut std::ffi::c_void);
  }
}

/// The scores of one palette-network call.
pub struct Scores {
  pub add: Vec<f32>,
  pub stop: f32,
  pub rows: Vec<Vec<f32>>,
  pub units: String,
}

#[cfg(any(target_os = "ios", target_os = "macos"))]
mod imp {
  use super::{ffi, Scores};
  use serde_json::Value;
  use std::ffi::{CStr, CString};
  use std::path::Path;

  fn c(s: &str) -> Result<CString, String> {
    CString::new(s).map_err(|e| e.to_string())
  }
  fn dir(p: &Path) -> Result<CString, String> {
    c(&p.to_string_lossy())
  }
  /// Takes ownership of a string the Swift side allocated.
  fn take(ptr: *mut std::ffi::c_char) -> Option<String> {
    if ptr.is_null() {
      return None;
    }
    let s = unsafe { CStr::from_ptr(ptr) }.to_string_lossy().into_owned();
    unsafe { ffi::free(ptr.cast()) };
    Some(s)
  }
  fn parsed(ptr: *mut std::ffi::c_char, what: &str) -> Result<Value, String> {
    let s = take(ptr).ok_or_else(|| format!("{what}: no photo, or the model is missing"))?;
    serde_json::from_str(&s).map_err(|e| e.to_string())
  }

  /// The most tubes and colors the bundled palette model takes, read from the model itself.
  pub fn limits(models: &Path) -> Option<(i32, i32)> {
    let (mut tubes, mut colors) = (0i32, 0i32);
    (unsafe { ffi::mix_net_limits(dir(models).ok()?.as_ptr(), &mut tubes, &mut colors) } == 1).then_some((tubes, colors))
  }
  /// Keeps the screen on (used by the self-test only).
  pub fn keep_awake() {
    unsafe { ffi::mix_keep_awake() }
  }
  /// Lets the page fill the whole screen, under the status bar and the home indicator.
  pub fn edge_to_edge() {
    unsafe { ffi::mix_edge_to_edge() }
  }
  pub fn set_image(slot: &str, bytes: &[u8]) -> Result<(), String> {
    match unsafe { ffi::mix_set_image(c(slot)?.as_ptr(), bytes.as_ptr(), bytes.len()) } {
      1 => Ok(()),
      _ => Err("The photo could not be read.".into()),
    }
  }
  pub fn detect_tubes(slot: &str, models: &Path) -> Result<Value, String> {
    parsed(unsafe { ffi::mix_detect_tubes(c(slot)?.as_ptr(), dir(models)?.as_ptr()) }, "tubes")
  }
  pub fn read_tube(slot: &str, models: &Path, x: f64, y: f64, w: f64, h: f64) -> Result<Value, String> {
    parsed(unsafe { ffi::mix_read_tube(c(slot)?.as_ptr(), dir(models)?.as_ptr(), x, y, w, h) }, "label")
  }
  pub fn focus(slot: &str, w: usize, h: usize) -> Result<Option<(Vec<u8>, &'static str)>, String> {
    let mut mask = vec![0u8; w * h];
    let kind = unsafe { ffi::mix_focus(c(slot)?.as_ptr(), w as i32, h as i32, mask.as_mut_ptr()) };
    Ok(match kind {
      1 => Some((mask, "people")),
      2 => Some((mask, "objects")),
      3 => Some((mask, "subject")),
      _ => None,
    })
  }
  pub fn palette_net(models: &Path, tx: &[f32], cx: &[f32], m: usize, k: usize, rows: &[i32]) -> Result<Scores, String> {
    if tx.len() != m * 36 || cx.len() != k * 13 || rows.iter().any(|&r| r < 0 || r as usize >= m) {
      return Err("palette network: wrong input sizes".into());
    }
    let mut out = vec![0f32; m + 1 + rows.len() * m];
    let code = unsafe { ffi::mix_palette_net(dir(models)?.as_ptr(), tx.as_ptr(), cx.as_ptr(), m as i32, k as i32, rows.as_ptr(), rows.len() as i32, out.as_mut_ptr()) };
    match code {
      1 => Ok(Scores {
        add: out[..m].to_vec(),
        stop: out[m],
        rows: out[m + 1..].chunks(m.max(1)).map(<[f32]>::to_vec).collect(),
        units: take(unsafe { ffi::mix_net_units() }).unwrap_or_default(),
      }),
      -1 => Err(format!("palette network: {m} tubes or {k} colors are more than the model takes")),
      _ => Err("palette network: the model is missing or failed".into()),
    }
  }
}

#[cfg(not(any(target_os = "ios", target_os = "macos")))]
mod imp {
  use super::Scores;
  use serde_json::Value;
  use std::path::Path;
  const NO: &str = "not available on this platform";
  pub fn edge_to_edge() {}
  pub fn keep_awake() {}
  pub fn limits(_: &Path) -> Option<(i32, i32)> { None }
  pub fn set_image(_: &str, _: &[u8]) -> Result<(), String> { Err(NO.into()) }
  pub fn detect_tubes(_: &str, _: &Path) -> Result<Value, String> { Err(NO.into()) }
  pub fn read_tube(_: &str, _: &Path, _: f64, _: f64, _: f64, _: f64) -> Result<Value, String> { Err(NO.into()) }
  pub fn focus(_: &str, _: usize, _: usize) -> Result<Option<(Vec<u8>, &'static str)>, String> { Ok(None) }
  pub fn palette_net(_: &Path, _: &[f32], _: &[f32], _: usize, _: usize, _: &[i32]) -> Result<Scores, String> { Err(NO.into()) }
}

pub use imp::*;
