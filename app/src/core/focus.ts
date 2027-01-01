// The focus area: the part of the picture that should count most. A mask of 0/1 per pixel at the working size.
// A suggestion comes from the phone (people, then salient objects) or, in a browser, from the rule below. The painter then steers it:
// a tap adds the area around that spot; a box keeps only what is inside it.
import type { Blocks, RGB } from "./types";

const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
/** OKLab, scaled so that a just-visible step is about 1. */
export const oklab = (c: RGB) => { const r = lin(c[0]), g = lin(c[1]), b = lin(c[2]), l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [100 * (0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s), 100 * (1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s), 100 * (0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s)]; };
const apart = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** What the focus tools know about a picture's blocks: which touch which, where each sits and how big it is. */
export interface Regions { B: Blocks; lab: number[][]; next: Set<number>[]; area: Float64Array; cx: Float64Array; cy: Float64Array; edge: Float64Array }
export function regions(B: Blocks): Regions {
  const { w, h, regions: R } = B, n = B.regionColors.length, next = Array.from({ length: n }, () => new Set<number>()), area = new Float64Array(n), cx = new Float64Array(n), cy = new Float64Array(n), edge = new Float64Array(n);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const a = R[i]; area[a]++; cx[a] += x; cy[a] += y; if (!x || !y || x === w - 1 || y === h - 1) edge[a]++;
    if (x + 1 < w && R[i + 1] !== a) { next[a].add(R[i + 1]); next[R[i + 1]].add(a); } if (y + 1 < h && R[i + w] !== a) { next[a].add(R[i + w]); next[R[i + w]].add(a); } }
  for (let a = 0; a < n; a++) if (area[a]) { cx[a] /= area[a] * w; cy[a] /= area[a] * h; }
  return { B, lab: B.regionColors.map(oklab), next, area, cx, cy, edge };
}
const paint = (G: Regions, on: (region: number) => boolean) => { const R = G.B.regions, keep = G.B.regionColors.map((_, a) => on(a)), m = new Uint8Array(R.length); for (let i = 0; i < R.length; i++) if (keep[R[i]]) m[i] = 1; return m; };
export const share = (m: Uint8Array | null) => { if (!m) return 0; let s = 0; for (let i = 0; i < m.length; i++) s += m[i]; return s / m.length; };

/** A tap: the block under the finger and the neighbors that continue it (similar color, step by step), added to the focus. */
export function include(G: Regions, mask: Uint8Array | null, x: number, y: number, reach = 9) {
  const { w, regions: R } = G.B, seed = R[y * w + x], seen = new Set([seed]), queue = [seed], most = 0.3 * R.length; let size = G.area[seed];   // one tap never takes more than about a third of the picture
  while (queue.length) { const a = queue.shift()!; for (const b of G.next[a]) if (!seen.has(b) && apart(G.lab[a], G.lab[b]) < reach && apart(G.lab[seed], G.lab[b]) < 2.2 * reach && size + G.area[b] < most) { seen.add(b); queue.push(b); size += G.area[b]; } }
  const add = paint(G, a => seen.has(a)); if (mask) for (let i = 0; i < add.length; i++) add[i] |= mask[i]; return add;
}
/** A box (fractions of the picture): the focus inside it, or, when the focus does not reach into the box, everything inside it. */
export function within(G: Regions, mask: Uint8Array | null, x0: number, y0: number, x1: number, y1: number) {
  const { w, h } = G.B, out = new Uint8Array(w * h), ax = Math.round(Math.min(x0, x1) * w), bx = Math.round(Math.max(x0, x1) * w), ay = Math.round(Math.min(y0, y1) * h), by = Math.round(Math.max(y0, y1) * h); let kept = 0;
  if (mask) for (let y = ay; y < by; y++) for (let x = ax; x < bx; x++) if (mask[y * w + x]) { out[y * w + x] = 1; kept++; }
  if (kept < 0.08 * (bx - ax) * (by - ay)) for (let y = ay; y < by; y++) out.fill(1, y * w + ax, y * w + bx);
  return out;
}
/** A suggestion without the phone's help: blocks near the middle that stand out from the picture's border. */
export function guess(G: Regions) {
  const n = G.lab.length, border = [0, 0, 0]; let be = 0; for (let a = 0; a < n; a++) { be += G.edge[a]; for (let k = 0; k < 3; k++) border[k] += G.edge[a] * G.lab[a][k]; }
  const bg = border.map(v => v / Math.max(1, be)), score = G.lab.map((c, a) => apart(c, bg) * Math.exp(-(((G.cx[a] - 0.5) / 0.32) ** 2 + ((G.cy[a] - 0.45) / 0.36) ** 2)) * (G.edge[a] > 0.25 * Math.sqrt(G.area[a]) ? 0.4 : 1));
  // Start from the block that stands out most and spread to touching blocks that also stand out, up to half the picture.
  const top = score.reduce((m, v, a) => v > score[m] ? a : m, 0), total = G.B.regions.length, on = new Set([top]), queue = [top]; let size = G.area[top];
  while (queue.length) { const a = queue.shift()!; for (const b of [...G.next[a]].sort((x, y) => score[y] - score[x])) if (!on.has(b) && score[b] >= 0.3 * score[top] && size + G.area[b] <= 0.5 * total) { on.add(b); queue.push(b); size += G.area[b]; } }
  return paint(G, a => on.has(a));
}
/** A mask from the phone, at any size, brought to the working size and snapped to whole blocks (a block is in when most of it is). */
export function snap(G: Regions, src: Uint8Array, sw: number, sh: number) {
  const { w, h, regions: R } = G.B, inside = new Float64Array(G.lab.length);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (src[Math.min(sh - 1, Math.floor((y + 0.5) * sh / h)) * sw + Math.min(sw - 1, Math.floor((x + 0.5) * sw / w))] > 127) inside[R[i]]++;
  return paint(G, a => inside[a] > 0.5 * G.area[a]);
}
