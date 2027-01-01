// The one place the page talks to the phone. In the iOS app these go to Swift (Core ML and Vision) through Tauri; in a plain
// browser `available` is false and the app uses its own fallbacks (typed search for paints, a rule-based focus, a JavaScript network).
import { invoke } from "@tauri-apps/api/core";
import { f32base64 } from "./core/bytes";
import { limits } from "./core/limits";
import type { RGB } from "./core/types";

export interface Tube { box: [number, number, number, number]; score: number }          // x, y, width, height as fractions of the photo
export interface Label { lines: string[]; swatch: RGB | null; ms: number }
const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
const bytes = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export const native = {
  /** True once start() has found the native side working: in the iOS (or macOS) app, not in a browser or on other desktops. */
  available: false,
  /** Ask the app what it can do, let it fill the screen, and take over the palette model's sizes. Call once, before the first screen. */
  start: async () => { if (!inTauri) return; try { const c = await invoke<{ native: boolean; tubes: number; colors: number }>("capabilities"); native.available = c.native; if (c.tubes > 0) limits.tubes = c.tubes; if (c.colors > 0) limits.colors = c.colors; } catch { /* stays unavailable */ } invoke("page_ready").catch(() => {}); },
  /** Hand a photo (JPEG, base64) to the native side; later calls refer to it by `slot`. */
  setImage: (slot: "tubes" | "target", jpeg: string) => invoke<void>("set_image", { slot, jpeg }),
  /** Paint tubes in the photo (tube segmentation model, Core ML). */
  detectTubes: (slot: string) => invoke<Tube[]>("detect_tubes", { slot }),
  /** One tube: the text on its label (Vision, four orientations) and the color of its printed swatch (swatch model). */
  readTube: (slot: string, box: number[]) => invoke<Label>("read_tube", { slot, x: box[0], y: box[1], w: box[2], h: box[3] }),
  /** Where the eye goes: people first, then salient objects (Vision). A w x h mask of 0..255, or null. */
  focus: async (slot: string, w: number, h: number) => { const r = await invoke<{ mask: string; kind: string } | null>("suggest_focus", { slot, w, h }); return r ? { mask: bytes(r.mask), kind: r.kind } : null; },
  /** One call of the palette model (Core ML). */
  net: (q: { tx: Float32Array; cx: Float32Array; M: number; K: number; rows: number[] }) => invoke<{ add: number[]; stop: number; rows: number[][]; units: string }>("palette_net", { tx: f32base64(q.tx), cx: f32base64(q.cx), m: q.M, k: q.K, rows: q.rows }),
};
