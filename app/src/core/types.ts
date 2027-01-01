// Shared shapes. A paint is known by its index in the paint data; saved things keep `brand|name` so they survive a data update.
import type { Adjust } from "./adjust";
export type RGB = [number, number, number];
export interface Paints {
  names: string[]; label: string[]; brand: string[]; /** Brand to its series (product line), where known. */ series?: Record<string, string>; how: string[]; pig: string[]; number: string[]; rgb: RGB[];
  K: number[][]; S: number[][]; M: number[][]; off: number[];
  palettes: { name: string; about: string; sets: Record<string, number[]> }[];
}
/** The picture cut into colors: `labels` gives each pixel its main color, `regions` its block (for focus tools). */
export interface Blocks { w: number; h: number; colors: RGB[]; weights: number[]; labels: Uint8Array; regions: Uint16Array; regionColors: RGB[]; ms: number }
/** One color's recipe: parts of paints, the target and what the paint model predicts for the mix. `aim`: the target as adjusted, when it was. */
export interface Recipe { target: RGB; aim?: RGB; rgb: RGB; dE: number; share: number; parts: [number, number][] }
/** An adjustment of the mix: one for the whole painting, and more for single colors on top of it (by color index). */
export interface Adjusted { all: Adjust; each: Record<number, Adjust> }
/** `adjust`, `matched`: how the mix was adjusted after matching, and the recipes as matched (to return to). `screened`: how refinement's candidate palettes were handled when the GPU ranked them first: how many there were, how many the exact step had to judge, the GPU's time and refinement's whole time. */
export interface Mix { tubes: number[]; recipes: Recipe[]; difference: number; method: string; ms: number; adjust?: Adjusted; matched?: Recipe[]; swapped?: { out: number[]; into: number[]; from: number }; screened?: { bits: number; candidates: number; judged: number; gpuMs: number; ms: number; sameAsFull?: boolean; fullMs?: number; objective?: number; fullObjective?: number } }
export interface Settings { source: "inventory" | "palette"; palette: string; brand: string; colors: number; tubes: number }
export const DEFAULTS: Settings = { source: "inventory", palette: "Zorn", brand: "Williamsburg", colors: 15, tubes: 6 };
export const hex = (c: readonly number[]) => "#" + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("").toUpperCase();
export const paintKey = (P: Paints, i: number) => P.brand[i] + "|" + P.label[i];
