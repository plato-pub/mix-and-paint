// What every screen shares: the paint data, the paints the user owns, the palettes on offer and the last settings. Loaded once, saved on change.
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { loadPaints } from "./core/mixer";
import { Matcher } from "./core/matcher";
import { kv } from "./core/store";
import { DEFAULTS, paintKey, type Paints, type Settings } from "./core/types";

/** A palette to mix from: a well-known one (a set of tubes per brand) or one of the user's own (`mine`, one set under ""). */
export interface Palette { name: string; about: string; sets: Record<string, number[]>; mine?: boolean }
interface App { P: Paints; matcher: Matcher; byKey: Map<string, number>; owned: number[]; add: (ids: number[]) => void; remove: (id: number) => void; settings: Settings; setSettings: (s: Settings) => void;
  /** The palettes on offer: the user's own first, then the well-known ones not removed. */
  palettes: Palette[]; removed: number;
  /** Make or change one of the user's palettes (`was`: its name until now). Returns what is wrong with the name, if anything. */
  putPalette: (name: string, ids: number[], was?: string) => string | void;
  /** Take a palette off the offer: the user's own is deleted, a well-known one hidden. Returns the undo. */
  dropPalette: (name: string) => () => void; restorePalettes: () => void }
interface Own { name: string; keys: string[] }
const Ctx = createContext<App | null>(null);
export const useApp = () => useContext(Ctx)!;

export function AppState({ children }: { children: React.ReactNode }) {
  const [P, setP] = useState<Paints | null>(null), [keys, setKeys] = useState<string[]>([]), [settings, set] = useState<Settings>(DEFAULTS), [mine, setMine] = useState<Own[]>([]), [hidden, setHidden] = useState<string[]>([]), [error, setError] = useState("");
  useEffect(() => { Promise.all([loadPaints(), kv.get<string[]>("inventory"), kv.get<Settings>("settings"), kv.get<Own[]>("palettes"), kv.get<string[]>("palettes-removed")]).then(([p, inv, s, own, gone]) => { setP(p); setKeys(inv || []); set({ ...DEFAULTS, ...s }); setMine(own || []); setHidden(gone || []); }, e => setError(String(e.message || e))); }, []);
  const index = useMemo(() => P && { matcher: new Matcher(P), byKey: new Map(P.label.map((_, i) => [paintKey(P, i), i])) }, [P]);
  const app = useMemo(() => { if (!P || !index) return null; const { byKey, matcher } = index;
    // Each change starts from the list as it is at that moment, so an Undo after other changes keeps them.
    const change = (f: (k: string[]) => string[]) => setKeys(prev => { const next = f(prev); kv.set("inventory", next).catch(() => {}); return next; });
    const own = (f: (m: Own[]) => Own[]) => setMine(prev => { const next = f(prev); kv.set("palettes", next).catch(() => {}); return next; }), hide = (f: (h: string[]) => string[]) => setHidden(prev => { const next = f(prev); kv.set("palettes-removed", next).catch(() => {}); return next; });
    // Brands in order of how well their paints are known to the mixing model, so a well-known palette opens on the most trusted brand.
    const DOUBT: Record<string, number> = { mixer: .25, cards: .3, maker: .3, brandcards: .4, tint: .45, unsure: .6, brand: .7, guess: .8 }, sum = new Map<string, [number, number]>();
    P.brand.forEach((b, i) => { const s = sum.get(b) || [0, 0]; s[0] += DOUBT[P.how[i]] ?? .45; s[1]++; sum.set(b, s); });
    const doubt = (b: string) => { const s = sum.get(b); return s ? s[0] / s[1] : 1; }, trusted = (sets: Record<string, number[]>) => Object.fromEntries(Object.entries(sets).sort((a, b) => doubt(a[0]) - doubt(b[0])));
    return { P, matcher, byKey, owned: keys.map(k => byKey.get(k)).filter((i): i is number => i !== undefined),
      add: (ids: number[]) => change(k => [...new Set([...k, ...ids.map(i => paintKey(P, i))])]), remove: (id: number) => change(k => k.filter(x => x !== paintKey(P, id))),
      settings, setSettings: (s: Settings) => { set(s); kv.set("settings", s).catch(() => {}); },
      palettes: [...mine.map(m => { const ids = m.keys.map(k => byKey.get(k)).filter((i): i is number => i !== undefined); return { name: m.name, about: `${ids.length} tube${ids.length === 1 ? "" : "s"}, yours`, sets: { "": ids }, mine: true }; }), ...P.palettes.filter(p => !hidden.includes(p.name)).map(p => ({ ...p, sets: trusted(p.sets) }))],
      removed: hidden.length,
      putPalette: (name: string, ids: number[], was?: string) => { name = name.trim(); if (!name) return "Give the palette a name.";
        if (name !== was && (mine.some(m => m.name === name) || P.palettes.some(p => p.name === name))) return `There is already a palette called “${name}”.`;
        const one = { name, keys: ids.map(i => paintKey(P, i)) }; own(prev => prev.some(m => m.name === was) ? prev.map(m => m.name === was ? one : m) : [one, ...prev]); },
      dropPalette: (name: string) => { const at = mine.findIndex(m => m.name === name), was = mine[at];
        if (was) { own(prev => prev.filter(m => m.name !== name)); return () => own(prev => prev.some(m => m.name === name) ? prev : [...prev.slice(0, at), was, ...prev.slice(at)]); }
        hide(prev => [...new Set([...prev, name])]); return () => hide(prev => prev.filter(n => n !== name)); },
      restorePalettes: () => hide(() => []) }; }, [P, index, keys, settings, mine, hidden]);
  if (error) return <div className="boot"><h1>Mix and Paint</h1><p>{error}</p></div>;
  if (!app) return <div className="boot"><h1>Mix and Paint</h1><p className="quiet">Opening your studio…</p></div>;
  return <Ctx.Provider value={app}>{children}</Ctx.Provider>;
}
