// Which paint is this? Ranks the paints against text read from a label (or typed by the user) and, when known, the label's swatch color.
// Two stages, as in the Python prototype: fragments of the words vote for a shortlist of 30, then every field of
// the shortlisted paints is scored: 4 x name + 2.5 x brand + 3 x color number + 1 x pigment + 0.35 x color family.
import type { Paints, RGB } from "./types";

const STOP = new Set(["oil", "oils", "colour", "color", "colours", "colors", "artist", "artists", "paint", "paints", "series", "made", "ml"]);
const fold = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f'’`]/g, "").toLowerCase();   // accents and apostrophes dropped: Payne's reads as paynes
export const tokens = (s: string) => fold(s).match(/[a-z]+|\d+/g) || [];

/** Broad color family from hue, saturation and brightness. */
export function family(c?: RGB | null) {
  if (!c) return null; const r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, hi = Math.max(r, g, b), d = hi - Math.min(r, g, b), sat = hi ? d / hi : 0;
  if (sat < 0.18) return hi > 0.75 ? "white" : hi < 0.2 ? "black" : "gray"; if (hi < 0.15) return "black";
  let h = hi === r ? ((g - b) / d) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360;
  return h < 15 || h >= 345 ? "red" : h < 45 ? "orange" : h < 75 ? "yellow" : h < 165 ? "green" : h < 255 ? "blue" : h < 315 ? "violet" : "red";
}
function distance(a: string, b: string) {
  let prev = Array.from({ length: a.length + 1 }, (_, i) => i);
  for (let j = 0; j < b.length; j++) { const cur = [j + 1]; for (let i = 0; i < a.length; i++) cur.push(Math.min(cur[i] + 1, prev[i + 1] + 1, prev[i] + (a[i] === b[j] ? 0 : 1))); prev = cur; }
  return prev[a.length];
}
/** How well two words agree: 1 exact; partial credit for one inside the other, or for a few wrong letters (two in any word of
 *  four letters or more, three in a word of six or more: labels photographed at an angle read like "Vetiow" and "Venchan"). */
function agree(a: string, b: string) {
  if (a === b) return 1; const lo = Math.min(a.length, b.length), hi = Math.max(a.length, b.length); if (lo < 4) return 0;
  if (a.includes(b) || b.includes(a)) return 0.85 * lo / hi + 0.15;
  if (hi - lo <= 2) { const d = distance(a, b); if (d <= (lo >= 6 ? 3 : 2)) return 1 - d / hi; }
  return 0;
}
const coverage = (terms: string[], words: string[]) => { const t = terms.filter(x => x.length >= 3 && !STOP.has(x)); return t.length && words.length ? t.reduce((s, x) => s + Math.max(...words.map(w => agree(x, w))), 0) / t.length : 0; };

export interface Match { paint: number; score: number; name: number; brand: number }
/** The first match can be ticked without asking: most of the name was read, the brand or more backs it, and no other paint
 *  comes close. A tie between "India Red" and "Venetian Red" is a question for the painter, not a guess. */
export const sure = (m: Match[]) => !!m[0] && m[0].score >= 4.5 && m[0].name >= 0.6 && (!m[1] || m[0].score - m[1].score >= 0.3);
/** A match is worth proposing when a good part of the paint's name was found in the text; a brand alone says too little. */
export const plausible = (m?: Match) => !!m && m.name >= 0.35;
export class Matcher {
  private name: string[][]; private brand: string[][]; private pig: string[][]; private fam: (string | null)[]; private index = new Map<string, number[]>();
  constructor(private P: Paints) {
    this.name = P.label.map(tokens); this.brand = P.brand.map(tokens); this.fam = P.rgb.map(family);
    this.pig = P.pig.map(s => (s.match(/P[A-Za-z]+\d+(?::\d+)?/g) || []).map(x => x.toLowerCase()));
    P.label.forEach((_, i) => { const seen = new Set<string>(); for (const w of [...this.name[i], ...this.brand[i]]) for (let n = 3; n <= Math.min(12, w.length); n++) for (let j = 0; j + n <= w.length; j++) seen.add(w.slice(j, j + n));
      for (const f of seen) { const p = this.index.get(f); p ? p.push(i) : this.index.set(f, [i]); } });
  }
  /** `lines`: text lines as read or typed. Returns the best paints first; empty when nothing in the text points at a paint.
   *  `prefer`: a brand to lean toward when the text does not settle it (the other tubes in the same photo are that brand). */
  rank(lines: string[], swatch?: RGB | null, limit = 5, prefer?: string): Match[] {
    const rows = [...new Set(lines.map(l => tokens(l).join(" ")).filter(Boolean))], rowWords = rows.map(r => r.split(" ")), words = [...new Set(rowWords.flat())], votes = new Map<number, number>();
    for (const w of words) { if (STOP.has(w)) continue; let hit: [number, number[]] | null = null;
      for (let n = Math.min(12, w.length); n >= 3 && !hit; n--) for (let j = 0; j + n <= w.length; j++) { const p = this.index.get(w.slice(j, j + n)); if (p && (!hit || p.length < hit[1].length)) hit = [n, p]; }
      if (hit) for (const i of hit[1]) votes.set(i, (votes.get(i) || 0) + hit[0]); }
    const padded = rows.map(r => " " + r + " "), whole = (t: string) => { const k = tokens(t).join(" "); return !!k && padded.some(r => r.includes(" " + k + " ")); };   // as whole words, in order
    this.P.number.forEach((n, i) => { if (whole(n)) votes.set(i, (votes.get(i) || 0) + 8); });
    const short = [...votes.keys()].sort((a, b) => votes.get(b)! - votes.get(a)! || a - b).slice(0, 30), fam = family(swatch);
    // A name is looked for within one line, or one line and one of the few after it: labels often break "Phthalo / Green" in two.
    const spans = rowWords.flatMap((r, i) => [r, ...rowWords.slice(i + 1, i + 4).map(n => [...r, ...n])]);
    return short.map(i => {
      const name = Math.max(...spans.map(r => coverage(this.name[i], r))), brand = coverage(this.brand[i], words);
      return { paint: i, name, brand, score: 4 * name + 2.5 * brand + 3 * (whole(this.P.number[i]) ? 1 : 0) + (this.pig[i].some(whole) ? 1 : 0) + (fam && fam === this.fam[i] ? 0.35 : 0) + (prefer && prefer === this.P.brand[i] ? 0.5 : 0) };
    }).sort((a, b) => b.score - a.score || a.paint - b.paint).slice(0, limit);
  }
}
