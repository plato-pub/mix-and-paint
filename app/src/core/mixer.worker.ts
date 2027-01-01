// The heavy work, off the main thread: cut a picture into main colors, choose tubes, and write the recipes.
// The palette model's network runs here in JavaScript, or on the main thread's native side (Core ML) when that exists:
// each network call is then posted out as { type: "net" } and answered with { type: "net-reply" }.
import { makeEngine, PM, PP, blockColours, makeAgent } from "./vendor.js";
import { EXACT_UP_TO as EXACT } from "./limits";
import { aims, recipesFor, stops, type ScaleAsk } from "./adjust";
import type { Adjusted, Blocks, Mix, Paints, RGB } from "./types";

const CHARGE = 0.1;   // what each tube on the palette costs, in units of color difference
let D: Paints, E: any, A: any, native = false, units = "", gpu = 0, check = false, MOST = 100;   // MOST: the most tubes the model takes, told at init
const waiting = new Map<number, { ok: (r: any) => void; fail: (e: Error) => void }>(); let calls = 0;
// Cancelling: the page names the last job it has dropped. A mix stops at its next question to the page (network, GPU), a scale at its next stop.
let dropped = 0;
const post = (m: any, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

/** Refinement's candidate palettes, ranked on the GPU by the page (core/screen.ts): the positions worth judging exactly. */
const screen = (pic: any, stats: { candidates: number; gpu: number }) => (trials: number[][]) => new Promise<number[] | null>((ok, fail) => {
  const id = ++calls, t = performance.now(); waiting.set(id, { fail, ok: r => { stats.candidates += trials.length; stats.gpu += performance.now() - t; ok(r.order); } });
  post({ type: "screen", id, colors: pic.colors, weights: pic.weights, trials });
});

/** The recipe tables of some of the candidates just ranked, read back from the GPU. */
const tables = (positions: number[]) => new Promise<Float32Array[] | null>((ok, fail) => { const id = ++calls; waiting.set(id, { fail, ok: r => ok(r.cols) }); post({ type: "tables", id, positions }); });

/** One network call answered by Core ML: add scores, stop, and for each chosen tube the scores of replacing it. */
const coreml = (q: any) => new Promise<any>((done, fail) => {
  const id = ++calls, { tx, cx, M, K } = q.x; waiting.set(id, { fail, ok: r => {
    const y = new Float32Array(2 * M + 1); y.set(r.add); y[2 * M] = r.stop; units = r.units || units;
    done({ y, replace: (picked: Uint8Array, last: number) => { let best = -1e30, move = null; q.picked.forEach((i: number, k: number) => { for (let j = 0; j < M; j++) if (!picked[j] && j !== last && r.rows[k][j] > best) { best = r.rows[k][j]; move = { out: i, into: j, score: best }; } }); return move; } });
  } });
  post({ type: "net", id, tx, cx, M, K, rows: q.picked });
});

function colors(m: { px: Uint8Array; w: number; h: number; mask: Uint8Array | null; K: number }): Blocks {
  const t = performance.now(), B = blockColours(m.px, m.w, m.h, m.mask ? Float32Array.from(m.mask) : null, m.K);
  return { w: m.w, h: m.h, colors: B.colors, weights: B.weights, labels: Uint8Array.from(B.labels), regions: Uint16Array.from(B.blockLabels), regionColors: B.blockColors, ms: performance.now() - t };
}

async function mix(m: { id: number; colors: RGB[]; weights: number[]; own: number[]; N: number }, say: (text: string) => void): Promise<Mix> {
  const live = <T extends any[], R>(f: (...a: T) => R) => (...a: T): R => { if (m.id <= dropped) throw new Error("cancelled"); return f(...a); }, ask = live(coreml);   // every question to the page first checks that this mix is still wanted
  const pic = { colors: m.colors, weights: m.weights }, own = m.own, N = Math.min(m.N, own.length), t = performance.now(), o = { charge: CHARGE };
  if (!own.length) throw new Error("There are no paints to choose from.");
  let tubes: number[], method: string, swapped: Mix["swapped"], screened: Mix["screened"];
  const diff = (set: number[]) => A.objective(pic, set, 0);
  if (own.length <= EXACT) { say("Trying every combination"); tubes = PP.partsExact(E, D, PM, pic, own, N, { value: 1, charge: CHARGE }).tubes; method = "every combination"; }
  else {
    let cand = own; if (own.length > MOST) { say("Narrowing down your paints"); cand = A.shortlist(pic, own, MOST); }
    say("Choosing tubes"); const r = native ? await A.playWith(ask, pic, cand, N, o) : A.play(pic, cand, N, o);
    say("Refining the palette"); const net = native ? ask : async (q: any) => A.local(q), stats = { candidates: 0, gpu: 0 }, t1 = performance.now();
    const p = gpu ? await A.polishWith(net, pic, cand, N, r.tubes, { ...o, screen: live(screen(pic, stats)), tables: gpu === 32 ? live(tables) : undefined }) : native ? await A.polishWith(net, pic, cand, N, r.tubes, o) : A.polish(pic, cand, N, r.tubes, o);
    if (gpu) { screened = { bits: gpu, candidates: stats.candidates, judged: p.judged - 1, gpuMs: stats.gpu, ms: performance.now() - t1 }; if (check) { const t2 = performance.now(), full = await A.polishWith(net, pic, cand, N, r.tubes, o); Object.assign(screened, { fullMs: performance.now() - t2, sameAsFull: full.tubes.slice().sort().join() === p.tubes.slice().sort().join(), objective: p.objective, fullObjective: full.objective }); } }   // check: a self-test build also refines without the screen, to compare
    tubes = p.tubes; method = native ? `Swapper on Core ML (${units})` : "Swapper in JavaScript"; const out = r.tubes.filter((x: number) => !tubes.includes(x));
    if (out.length) swapped = { out, into: tubes.filter(x => !r.tubes.includes(x)), from: diff(r.tubes) };
  }
  say("Writing recipes"); const recipes = recipesFor(E, D, m.colors, m.weights, tubes);
  const used = new Set(recipes.flatMap((r: any) => r.parts.map((p: number[]) => p[1])));
  return { tubes: tubes.filter(x => used.has(x)), recipes, difference: recipes.reduce((s: number, r: any) => s + r.share * r.dE, 0), method, ms: performance.now() - t, swapped, screened };
}

// Adjusting a finished mix (core/adjust.ts). A scale's stops are posted one by one as they are worked out; a newer request, or a new mix, ends an older scale.
let scaling = 0;
async function scale(m: ScaleAsk & { id: number }) { scaling = m.id;
  for (const e of stops(E, D, m)) { post({ type: "progress", id: m.id, data: e }); await new Promise(r => setTimeout(r)); if (scaling !== m.id || m.id <= dropped) break; }
  post({ type: "done", id: m.id, result: null }); }
const adjusted = (m: { colors: RGB[]; weights: number[]; tubes: number[]; adjust: Adjusted }) => recipesFor(E, D, m.colors, m.weights, m.tubes, aims(m.colors, m.adjust));

self.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  try {
    if (m.type === "init") { D = m.paints; E = makeEngine(D); native = !m.weights; gpu = m.gpu; check = m.check; MOST = m.most; A = makeAgent(m.weights || { cfg: { width: 128, layers: 4, swap: true }, data: {} }, E, D, PM, PP); post({ type: "ready" }); }
    else if (m.type === "net-reply" || m.type === "screen-reply" || m.type === "tables-reply") { const f = waiting.get(m.id); waiting.delete(m.id); m.error ? f?.fail(new Error(m.error)) : f?.ok(m); }   // a failed call fails the mix that asked
    else if (m.type === "colors") { const B = colors(m); post({ type: "done", id: m.id, result: B }, [B.labels.buffer, B.regions.buffer]); }
    else if (m.type === "cancel") { dropped = m.upto; scaling = 0; }
    else if (m.type === "scale") await scale(m);
    else if (m.type === "adjust") post({ type: "done", id: m.id, result: adjusted(m) });
    else if (m.type === "mix") { scaling = 0; post({ type: "done", id: m.id, result: await mix(m, text => post({ type: "progress", id: m.id, text })) }); }
  } catch (err: any) { post({ type: "error", id: m.id, text: String(err?.message || err) }); }
};
