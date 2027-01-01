// The page's side of the mixing worker: load the paint data once, then ask for colors and mixes as promises.
import { limits } from "./limits";
import { Screen } from "./screen";
import type { ScaleAsk, ScaleEvent } from "./adjust";
import type { Adjusted, Blocks, Mix, Paints, Recipe, RGB } from "./types";

/** One call of the palette model, answered outside the worker (Core ML on the phone). Set once at start by the app; unset means JavaScript. */
export type Net = (q: { tx: Float32Array; cx: Float32Array; M: number; K: number; rows: number[] }) => Promise<{ add: number[]; stop: number; rows: number[][]; units: string }>;
let net: Net | null = null;
export const useNet = (f: Net | null) => { net = f; };

const json = (url: string, what: string) => fetch(url).then(r => { if (!r.ok) throw new Error(`${what} is missing. Run \`npm run assets\`.`); return r.json(); });
let paints: Promise<Paints> | null = null;
/** The paint data, loaded once; a failed load is tried again on the next call. */
export const loadPaints = () => paints ??= json("/data/paints.json", "The paint data").catch(e => { paints = null; throw e; });

class Mixer {
  private w: Worker | null = null; private ready: Promise<void> | null = null; private id = 0; private gen = 0; private gpu: Screen | null | undefined;
  private jobs = new Map<number, { done: (v: any) => void; fail: (e: Error) => void; say?: (t: any) => void }>();
  private start() {
    return this.ready ??= (async () => {
      const P = await loadPaints(), weights = net ? null : await json("/data/swapper.json", "The palette model");
      const gpu = this.gpu ??= Screen.make(P);   // refinement's first look runs on the GPU where it can
      const w = this.w = new Worker(new URL("./mixer.worker.ts", import.meta.url), { type: "module" });
      await new Promise<void>((ok, fail) => {
        w.onerror = e => { const err = new Error(e.message || "The mixing worker stopped."); fail(err); this.failAll(err); };
        w.onmessage = async e => { const m = e.data, j = this.jobs.get(m.id);
          if (m.type === "ready") ok();
          else if (m.type === "progress") j?.say?.(m.text ?? m.data);
          else if (m.type === "screen") { let order: number[] | null = null; try { order = gpu!.rank(m.colors, m.weights, m.trials); } catch { /* the exact step then judges them all */ } w.postMessage({ type: "screen-reply", id: m.id, order }); }
          else if (m.type === "tables") { let cols: Float32Array[] | null = null; try { cols = gpu!.tables(m.positions); } catch { /* the worker then builds them itself */ } w.postMessage({ type: "tables-reply", id: m.id, cols }, cols ? cols.map(c => c.buffer) : []); }
          else if (m.type === "net") net!(m).then(r => w.postMessage({ type: "net-reply", id: m.id, ...r }), err => w.postMessage({ type: "net-reply", id: m.id, error: String(err?.message || err) }));
          else if (j) { this.jobs.delete(m.id); m.type === "done" ? j.done(m.result) : j.fail(new Error(m.text)); }
          else if (m.type === "error" && m.id === undefined) this.failAll(new Error(m.text)); };   // an error with an id belongs to a job already dropped
        w.postMessage({ type: "init", paints: P, weights, gpu: gpu ? (gpu.precise ? 32 : 16) : 0, check: !!import.meta.env.VITE_SELFTEST, most: limits.tubes });
      });
    })().catch(e => { this.ready = null; throw e; });
  }
  private failAll(e: Error) { for (const j of this.jobs.values()) j.fail(e); this.jobs.clear(); }
  private async ask<T>(msg: object, say?: (t: any) => void, transfer: Transferable[] = []) {
    const gen = this.gen; await this.start(); if (gen !== this.gen) throw new Error("cancelled"); const id = ++this.id;
    return new Promise<T>((done, fail) => { this.jobs.set(id, { done, fail, say }); this.w!.postMessage({ ...msg, id }, transfer); });
  }
  /** Cut the picture into K main colors; pixels inside `mask` count three times. */
  colors(px: Uint8Array, w: number, h: number, mask: Uint8Array | null, K: number) { return this.ask<Blocks>({ type: "colors", px, w, h, mask, K }); }
  /** Choose at most N of the `own` paints for these colors, and a recipe for each color. */
  mix(colors: RGB[], weights: number[], own: number[], N: number, say?: (t: string) => void) { return this.ask<Mix>({ type: "mix", colors, weights, own, N }, say).then(m => { if (import.meta.env.VITE_SELFTEST) (window as any).__mix = m; return m; }); }   // the self-test reads the last mix's timings
  /** Work out the stops of one adjustment scale for a finished mix; `on` hears each stop as it is ready. A newer call ends an older one. */
  scale(q: ScaleAsk, on: (e: ScaleEvent) => void) { return this.ask<void>({ type: "scale", ...q }, on); }
  /** The recipes of a finished mix under an adjustment. */
  adjusted(colors: RGB[], weights: number[], tubes: number[], adjust: Adjusted) { return this.ask<Recipe[]>({ type: "adjust", colors, weights, tubes, adjust }); }
  /** Drop whatever is running. The worker is kept and told to stop at its next pause: ending a worker and starting another each time
   *  costs the page's process memory it gets back slowly, and on an iPhone that has ended the whole page. */
  cancel() { this.gen++; this.failAll(new Error("cancelled")); this.w?.postMessage({ type: "cancel", upto: this.id }); }
}
export const mixer = new Mixer();
