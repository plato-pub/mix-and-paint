// "Make the whole painting lighter (warmer, softer…)". An adjustment moves the colors aimed at, never the tubes: each main color
// shifts along one quality while the other two are held, and the recipes are then worked out again from the same tubes.
// Because warmth and strength are held, the paint model itself lands on common oil practice: lighter comes out as white with a
// warm light tube (white alone would cool and weaken the color), darker as two dark tubes before black, softer as a touch of
// the tube nearest the color's opposite.
import { PM, PP } from "./vendor.js";
import type { Adjusted, Paints, Recipe, RGB } from "./types";

/** Stops on each scale, from -STOPS to STOPS; 0 is the color as matched. */
export interface Adjust { light: number; warm: number; strong: number }
export type Quality = keyof Adjust;
export const STOPS = 4, NONE: Adjust = { light: 0, warm: 0, strong: 0 };
export const QUALITIES: { key: Quality; name: string; low: string; high: string }[] = [
  { key: "light", name: "Light", low: "Darker", high: "Lighter" }, { key: "warm", name: "Warmth", low: "Cooler", high: "Warmer" }, { key: "strong", name: "Strength", low: "Softer", high: "Stronger" }];
export const plus = (a: Adjust, b: Adjust = NONE): Adjust => ({ light: a.light + b.light, warm: a.warm + b.warm, strong: a.strong + b.strong });
export const isNone = (a?: Adjust) => !a || (!a.light && !a.warm && !a.strong);
/** In words: "lighter 2, warmer 1". */
export const words = (a: Adjust) => QUALITIES.filter(q => a[q.key]).map(q => `${(a[q.key] > 0 ? q.high : q.low).toLowerCase()} ${Math.abs(a[q.key])}`).join(", ");

// OKLab (Björn Ottosson): lightness and the two color axes are close to how even steps look.
const lin = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4, back = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const toLab = (c: readonly number[]) => { const r = lin(c[0]), g = lin(c[1]), b = lin(c[2]), l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]; };
const toRgb = (L: number, a: number, b: number): RGB => { const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(v => Math.max(0, Math.min(255, back(Math.max(0, v))))) as RGB; };

const LIGHT = 0.03, WARM = 0.012, STRONG = 1.18, TOWARD = [Math.cos(1), Math.sin(1)];   // per stop; warm points at orange (about 57° in OKLab)
/** The color to aim at: `c` moved by an adjustment. Lightness moves alone; warmth slides toward orange or away from it; strength scales how far the color sits from gray. */
export function shift(c: readonly number[], a: Adjust): RGB {
  if (isNone(a)) return [c[0], c[1], c[2]];
  const [L, x, y] = toLab(c), k = STRONG ** a.strong;
  return toRgb(Math.max(0, Math.min(1, L + LIGHT * a.light)), x * k + WARM * a.warm * TOWARD[0], y * k + WARM * a.warm * TOWARD[1]);
}

// ---- Recipes for adjusted colors, and the stops of one scale.

/** One stop of a scale: the whole painting's recipes with the scale set there, and how far (weighted) they sit from the colors aimed at. */
export interface Stop { at: number; recipes: Recipe[]; reach: number }
/** What a scale reports as it is worked out: a stop, or that one direction ends (`help`: a paint outside the palette that would take it further). */
export type ScaleEvent = { stop: Stop } | { end: 1 | -1; help?: number };
export interface ScaleAsk { colors: RGB[]; weights: number[]; tubes: number[]; adjust: Adjusted; quality: Quality; only: number; own: number[] }

/** The colors aimed at under an adjustment: the whole-painting one, plus each color's own. */
export const aims = (colors: RGB[], a: Adjusted) => colors.map((c, k) => shift(c, plus(a.all, a.each[k])));
/** A recipe in parts for every color from these tubes, light kept lighter than dark across the painting. `colors` are the photo's; `aim` the adjusted ones when there are any. */
export function recipesFor(E: any, D: Paints, colors: RGB[], weights: number[], tubes: number[], aim?: RGB[], table?: any): Recipe[] {
  const made = PP.handMix(E, D, PM, { colors: aim || colors, weights }, tubes, { steps: "parts", keep: true, value: 1, table, ...(aim && { shun: tubes.filter(t => /\bPBk/.test(D.pig[t])), fee: BLACK }) });
  return made.map((r: any, k: number) => ({ target: colors[k], ...(aim && { aim: aim[k] }), rgb: r.rgb.map(Math.round), dE: r.dE, share: weights[k], parts: r.ids.map((id: number, i: number) => [r.parts[i], id]).filter((x: number[]) => x[0] > 0) }));
}
const BLACK = 1;   // an adjusted recipe with black in it counts as this much further from its color: black only where it clearly does better
const FOLLOW = 0.3, STRAIN = 3;   // a stop counts while the mix has moved at least this share of what was asked, and misses its aims by no more than this over the middle stop
/** The stops of one scale, from the middle outward each way, with every other setting as it is. `only` < 0 moves the whole painting, else that one color.
 *  A direction ends where the tubes stop following: the mix barely moves, or strays too far from what is aimed at. */
export function* stops(E: any, D: Paints, q: ScaleAsk): Generator<ScaleEvent> {
  const table = PM.build(D, q.tubes, "parts"), far = (a: readonly number[], b: readonly number[]): number => E.gap(E.key(a), E.key(b)), watch = q.only < 0 ? q.colors.map((_, k) => k) : [q.only], w = (k: number) => q.only < 0 ? q.weights[k] : 1;
  const set = (s: number): Adjusted => q.only < 0 ? { all: { ...q.adjust.all, [q.quality]: s }, each: q.adjust.each } : { all: q.adjust.all, each: { ...q.adjust.each, [q.only]: { ...NONE, ...q.adjust.each[q.only], [q.quality]: s } } };
  const at = (s: number) => { const aim = aims(q.colors, set(s)), recipes = recipesFor(E, D, q.colors, q.weights, q.tubes, aim, table); return { at: s, recipes, reach: recipes.reduce((t, r) => t + r.share * r.dE, 0), aim }; };
  const mid = at(0); yield { stop: mid };
  type At = ReturnType<typeof at>; const moved = (a: At, b: At) => { let asked = 0, got = 0; for (const k of watch) { asked += w(k) * far(a.aim[k], b.aim[k]); got += w(k) * far(a.recipes[k].rgb, b.recipes[k].rgb); } return { asked, got }; };
  // Recipes come in whole parts, so one stop may barely move the mix and the next catch up: a stop counts if the mix has followed since the middle, or does by the stop after.
  const follows = (cur: At) => { const m = moved(cur, mid); return m.got >= FOLLOW * m.asked && cur.reach <= mid.reach + STRAIN; };
  for (const dir of [1, -1] as const) {
    let prev = mid, s = 1;
    for (; s <= STOPS; s++) { const cur = at(dir * s), next = !follows(cur) && s < STOPS ? at(dir * (s + 1)) : null;
      if (moved(cur, prev).asked < 0.2 || !(follows(cur) || (next && follows(next)))) {   // ends here; would a paint the painter owns take it further?
        let help: number | undefined, top = 0.5;
        for (const p of q.own) if (!q.tubes.includes(p)) { let gain = 0; for (const k of watch) { const r = prev.recipes[k], total = r.parts.reduce((t, x) => t + x[0], 0), with_ = E.rgb([...r.parts.map(x => x[1]), p], [...r.parts.map(x => x[0]), total / 5]); gain += w(k) * Math.max(0, far(r.rgb, cur.aim[k]) - far(with_, cur.aim[k])); } if (gain > top) { top = gain; help = p; } }
        yield { end: dir, help }; break; }
      yield { stop: cur }; prev = cur; if (next) { yield { stop: next }; prev = next; s++; } }
    if (s > STOPS) yield { end: dir };
  }
}
