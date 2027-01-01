// One painting, start to finish, on one screen: confirm the focus, choose what to mix from, look at the mixed preview, tap for recipes.
// Every step can be revisited: "Change" reopens the choices (and leads back to the focus), a running mix can be cancelled, and
// leaving with unsaved work asks first. On the result, one scale adjusts the whole painting (or the tapped color) with the tubes kept.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isNone, NONE, QUALITIES, STOPS, words, type Adjust, type Quality, type Stop } from "../core/adjust";
import * as F from "../core/focus";
import { base64 } from "../core/bytes";
import { imageOf, loadPhoto, mixThumb, type Photo } from "../photo";
import { limits, MAX_PALETTE } from "../core/limits";
import { mixer } from "../core/mixer";
import { paintings, type Kept, type Painting } from "../core/store";
import { hex, paintKey, type Blocks, type Mix, type Recipe, type RGB, type Settings } from "../core/types";
import { native } from "../native";
import { useApp } from "../state";
import { Color, Icon, icons, Scale, Sheet, Stepper, Swatch, toast, maker } from "./bits";
import { Picture } from "./Picture";
import type { Stage } from "./stage";

type Step = "opening" | "focus" | "mixing" | "result";
const verdict = (d: number) => d < 1.5 ? "Very close to the photo" : d < 2.5 ? "Close to the photo" : d < 4 ? "A fair match" : "A rough match with these paints";
const lum = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const today = () => new Date().toLocaleDateString(undefined, { day: "numeric", month: "short" });
const newId = () => crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
/** A saved painting's paint record; early saves kept only the key. */
const kept = (v: Kept | string): Kept => typeof v === "string" ? { key: v, label: v.split("|")[1] || v, rgb: [128, 128, 128] } : v;

export function Studio({ file, saved, onClose, refresh }: { file?: File; saved?: Painting; onClose: (changed: boolean) => void; refresh: () => void }) {
  const { P, byKey, owned, settings, setSettings, palettes, putPalette, dropPalette } = useApp(), stage = useRef<Stage | null>(null), busy = useRef(false), used = useRef<Settings>(saved?.settings || settings);
  const [step, setStep] = useState<Step>("opening"), [photo, setPhoto] = useState<Photo | null>(null), [G, setG] = useState<F.Regions | null>(null), [suggested, setSuggested] = useState<Uint8Array | null>(null), [mask, setMask] = useState<Uint8Array | null>(null);
  const [box, setBox] = useState<number[] | null>(null), boxed = useRef<{ at: number[]; base: Uint8Array | null } | null>(null), [setup, setSetup] = useState(false), [leaving, setLeaving] = useState(false), [say, setSay] = useState(""), [error, setError] = useState("");
  const [blocks, setBlocks] = useState<Blocks | null>(null), [mix, setMix] = useState<Mix | null>(null), [sel, setSel] = useState(-1), [quality, setQuality] = useState<Quality>("light"), [made, setMade] = useState(0), [scale, setScale] = useState<{ stops: Map<number, Stop>; help: Record<number, number | undefined>; done: boolean } | null>(null), [name, setName] = useState(saved?.name || ""), [dirty, setDirty] = useState(!saved), [saving, setSaving] = useState(false);
  // Paints a saved painting used that the paint data no longer has get a negative id and keep the name and color they were saved with.
  const gone = useRef(new Map<number, Kept>()), label = (t: number) => t >= 0 ? P.label[t] : `${gone.current.get(t)?.label} (no longer listed)`, color = (t: number): RGB => t >= 0 ? P.rgb[t] : gone.current.get(t)?.rgb || [128, 128, 128];
  const offered = useMemo(() => palettes.filter(p => Object.values(p.sets)[0].length > 0), [palettes]), palette = offered.find(p => p.name === settings.palette) || offered[0], brands = palette ? Object.keys(palette.sets) : [];
  const brand = brands.includes(settings.brand) ? settings.brand : brands[0], own = settings.source === "inventory" ? owned : palette?.sets[brand] || [], [title, setTitle] = useState("");

  // Open: a new photo (find the focus), or a saved painting (straight to its result).
  useEffect(() => { let live = true, url = ""; (async () => {
    const ph = await loadPhoto(saved ? saved.photo : file!, 1600, saved && [saved.w, saved.h]); url = ph.url; if (!live) return; setPhoto(ph);
    const img = await imageOf(ph.url); if (!live) return; await new Promise(r => requestAnimationFrame(r)); stage.current?.photo(img);
    if (saved) { const id = (i: number) => { const k = kept(saved.paints[i]), now = byKey.get(k.key); if (now !== undefined) return now; gone.current.set(-i - 1, k); return -i - 1; };
      setMask(saved.focus); setBlocks({ w: saved.w, h: saved.h, colors: saved.colors as RGB[], weights: saved.weights, labels: saved.labels, regions: new Uint16Array(0), regionColors: [], ms: 0 });
      const ids = (rs: Recipe[]) => rs.map(r => ({ ...r, parts: r.parts.map(p => [p[0], id(p[1])] as [number, number]) }));
      setMix({ ...saved.mix, tubes: saved.mix.tubes.map(id), recipes: ids(saved.mix.recipes), matched: saved.mix.matched && ids(saved.mix.matched) }); setStep("result"); }
    const B = await mixer.colors(ph.px, ph.pw, ph.ph, null, limits.colors), g = F.regions(B); if (!live) return; setG(g);
    let m: Uint8Array | null = null;
    if (native.available) try { await native.setImage("target", await base64(ph.blob)); const r = await native.focus("target", ph.pw, ph.ph); if (r) m = F.snap(g, r.mask, ph.pw, ph.ph); } catch { /* fall back to the rule */ }
    if (!m || F.share(m) < 0.02 || F.share(m) > 0.9) m = F.guess(g); if (!live) return;
    setSuggested(m); if (!saved) { setMask(m); setStep("focus"); }
  })().catch(e => live && e.message !== "cancelled" && setError(String(e.message || e))); return () => { live = false; mixer.cancel(); if (url) URL.revokeObjectURL(url); }; // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // What the picture shows at each step.
  useEffect(() => { const s = stage.current; if (!s || !photo) return;
    if (step === "focus") { s.pick(-1); s.mask(mask, photo.pw, photo.ph); s.to({ mixed: 0, dim: mask ? 1 : 0 }); }
    else if (step === "mixing") { s.pick(-1); s.mask(mask, photo.pw, photo.ph); s.to({ mixed: 0, dim: 0.5 }); }
    else if (step === "result" && blocks && mix) { s.labels(blocks.labels, blocks.w, blocks.h); s.palette(mix.recipes.map(r => r.rgb)); s.mask(null); s.pick(sel); s.to({ mixed: 1, dim: sel >= 0 ? 0.7 : 0 }); }
  }, [step, mask, photo, blocks, mix, sel]);

  const run = useCallback(async (st: Settings, from: number[]) => { if (!photo || busy.current) return; busy.current = true; const back: Step = mix ? "result" : "focus"; setSetup(false); setSel(-1); setStep("mixing"); setError(""); setSay("Finding the main colors");
    try { const B = await mixer.colors(photo.px, photo.pw, photo.ph, mask, st.colors), m = await mixer.mix(B.colors, B.weights, from, st.tubes, setSay); gone.current.clear(); used.current = st; setBlocks(B); setMix(m); setMade(n => n + 1); setDirty(true); setStep("result"); }
    catch (e: any) { if (e.message !== "cancelled") setError(e.message); setStep(back); } finally { busy.current = false; } }, [photo, mask, mix]);
  const tap = useCallback((x: number, y: number) => { if (!photo) return; const px = Math.min(photo.pw - 1, Math.floor(x * photo.pw)), py = Math.min(photo.ph - 1, Math.floor(y * photo.ph));
    if (step === "focus" && G) { boxed.current = null; setBox(null); setMask(m => F.include(G, m, px, py)); } else if (step === "result" && blocks) { const k = blocks.labels[py * blocks.w + px]; setSel(s => s === k ? -1 : k); } }, [photo, step, G, blocks]);
  // A drag that starts inside the box moves it; any other drag draws a new one. The box always cuts the focus as it was before the
  // first box (with no focus, the box itself becomes the focus).
  const drag = useCallback((x0: number, y0: number, x1: number, y1: number, done: boolean) => { if (!G) return; const old = boxed.current, b = old?.at, inside = b && x0 >= b[0] && x0 <= b[2] && y0 >= b[1] && y0 <= b[3];
    let at: number[]; if (inside) { const dx = Math.max(-b[0], Math.min(1 - b[2], x1 - x0)), dy = Math.max(-b[1], Math.min(1 - b[3], y1 - y0)); at = [b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy]; } else at = [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)];
    setBox(at); if (!done) return; if (at[2] - at[0] < 0.05 || at[3] - at[1] < 0.05) return setBox(b || null);
    const base = old ? old.base : mask; boxed.current = { at, base }; setMask(F.within(G, base, at[0], at[1], at[2], at[3])); }, [G, mask]);
  const undrag = useCallback(() => setBox(boxed.current?.at || null), []), clearBox = () => { boxed.current = null; setBox(null); };

  const save = async () => { if (!photo || !blocks || !mix || saving) return; setSaving(true);
    try { const paints: Record<number, Kept> = {}; for (const t of new Set([...mix.tubes, ...mix.recipes.flatMap(r => r.parts.map(p => p[1]))])) paints[t] = t >= 0 ? { key: paintKey(P, t), label: P.label[t], rgb: P.rgb[t] } : gone.current.get(t)!;
      await paintings.save({ id: saved?.id || newId(), name: name.trim() || `Painting, ${today()}`, created: saved?.created || Date.now(), photo: photo.blob, thumb: mixThumb(blocks.labels, blocks.w, blocks.h, mix.recipes.map(r => r.rgb)), w: blocks.w, h: blocks.h, focus: mask, settings: used.current, colors: blocks.colors, weights: blocks.weights, labels: blocks.labels, mix, paints });
      toast("Saved to Paintings"); onClose(true); }
    catch (e: any) { setSaving(false); toast(`Could not save: ${e?.message || e}`); } };
  const remove = async () => { if (!saved) return; try { await paintings.remove(saved.id); toast(`Deleted “${saved.name}”`, () => { paintings.save(saved).then(refresh, () => toast("Could not bring it back")); }); onClose(true); } catch (e: any) { toast(`Could not delete: ${e?.message || e}`); } };
  const close = () => dirty && mix ? setLeaving(true) : onClose(false);
  const recipe = mix && sel >= 0 ? mix.recipes[sel] : null;
  // Adjusting: the scale for one quality, for the whole painting or the tapped color. Its stops are worked out ahead (every other
  // setting as it is), so sliding only swaps recipes; they are worked out again when anything else about the adjustment changes.
  const adj = mix?.adjust, can = !!mix && !!blocks && mix.tubes.length > 0 && mix.tubes.every(t => t >= 0) && mix.recipes.every(r => r.parts.every(p => p[1] >= 0)), mine = sel >= 0 ? adj?.each[sel] : adj?.all, value = mine?.[quality] ?? 0;
  const frame = can && step === "result" ? JSON.stringify([made, quality, sel, sel < 0 ? { ...adj?.all, [quality]: 0 } : adj?.all, sel < 0 ? adj?.each : { ...adj?.each, [sel]: { ...adj?.each[sel], [quality]: 0 } }]) : "";
  useEffect(() => { if (!frame || !mix || !blocks) return setScale(null); let live = true; setScale({ stops: new Map(), help: {}, done: false });
    mixer.scale({ colors: blocks.colors, weights: blocks.weights, tubes: mix.tubes, adjust: mix.adjust || { all: NONE, each: {} }, quality, only: sel, own: used.current.source === "inventory" ? owned : [] },
      e => live && setScale(s => s && ("stop" in e ? { ...s, stops: new Map(s.stops).set(e.stop.at, e.stop) } : { ...s, help: { ...s.help, [e.end]: e.help } }))).then(() => live && setScale(s => s && { ...s, done: true }), () => {});
    return () => { live = false; }; // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame]);
  const reach = scale ? [...scale.stops.keys()] : [], lo = Math.min(0, ...reach), hi = Math.max(0, ...reach);
  const commit = (all: Adjust, each: Record<number, Adjust>, recipes: Recipe[]) => { if (!mix) return; const matched = mix.matched || mix.recipes, plain = isNone(all) && !Object.keys(each).length;
    setMix(plain ? { ...mix, recipes: matched, adjust: undefined, matched: undefined } : { ...mix, recipes, adjust: { all, each }, matched }); setDirty(true); };
  const slide = (to: number) => { const st = scale?.stops.get(to); if (!st || to === value) return; const each = { ...adj?.each }, all = sel < 0 ? { ...NONE, ...adj?.all, [quality]: to } : adj?.all || NONE;
    if (sel >= 0) { const a = { ...NONE, ...each[sel], [quality]: to }; if (isNone(a)) delete each[sel]; else each[sel] = a; } commit(all, each, st.recipes); };
  // Reset: the whole painting back to the match, or one color back to what the whole-painting setting gives it.
  const reset = async () => { if (!mix || !blocks || !adj) return; if (sel < 0) return commit(NONE, {}, []); const each = { ...adj.each }; delete each[sel];
    if (isNone(adj.all) && !Object.keys(each).length) return commit(NONE, {}, []); try { commit(adj.all, each, await mixer.adjusted(blocks.colors, blocks.weights, mix.tubes, { all: adj.all, each })); } catch { /* left as it was */ } };
  const Q = QUALITIES.find(q => q.key === quality)!, stuck = scale?.done ? (hi < STOPS && value >= hi ? 1 : lo > -STOPS && value <= lo ? -1 : 0) : 0, help = stuck ? scale!.help[stuck] : undefined;
  const adjuster = can && <div className="adjust">
    <div className="seg three" role="tablist" aria-label="What to adjust">{QUALITIES.map(q => <button key={q.key} role="tab" aria-selected={q.key === quality} onClick={() => setQuality(q.key)}>{q.name}{mine?.[q.key] ? <i className="dot" /> : null}</button>)}</div>
    <Scale low={Q.low} high={Q.high} most={STOPS} value={value} lo={lo} hi={hi} busy={!scale?.done} onChange={slide} />
    <div className="row note"><small className="quiet grow">{stuck ? `These tubes go no ${(stuck > 0 ? Q.high : Q.low).toLowerCase()}${value ? " than this" : ""}.${help !== undefined ? ` ${label(help)} from your paints would help.` : ""}`
      : !isNone(mine) ? `${sel < 0 ? "Whole painting" : "This color"}: ${words(mine!)}.` : sel < 0 ? "Adjusts every color together. The tubes stay the same." : "Adjusts this color only, on top of the whole painting."}</small>
      {!isNone(mine) && <button className="link" onClick={reset}>Reset</button>}</div></div>;
  const shades = useMemo(() => mix ? mix.recipes.map((_, k) => k).sort((a, b) => lum(mix.recipes[a].rgb) - lum(mix.recipes[b].rgb)) : [], [mix]);
  const backToResult = step === "focus" && !!mix, show = (mixed: number) => stage.current?.to({ mixed });

  return <section className="screen studio">
    <header className="bar over">
      {backToResult ? <button className="icon" aria-label="Back to the result" onClick={() => setStep("result")}><Icon d={icons.back} /></button> : <button className="icon" aria-label="Close" onClick={close}><Icon d={icons.close} /></button>}
      {step === "result" ? <input className="title" value={name} onChange={e => { setName(e.target.value); setDirty(true); }} placeholder="Name this painting" aria-label="Name" enterKeyHint="done" onKeyDown={e => e.key === "Enter" && e.currentTarget.blur()} /> : <h1>{step === "focus" ? "Focus" : ""}</h1>}
      {step === "result" && saved && <button className="icon quiet" aria-label="Delete this painting" onClick={remove}><Icon d={icons.trash} /></button>}
      {step === "result" && <button className="btn small primary" disabled={!dirty || saving} onClick={save}>{saving ? "Saving…" : saved && !dirty ? "Saved" : "Save"}</button>}
    </header>
    <div className="canvas">
      {photo && <Picture ref={stage} w={photo.w} h={photo.h} zoom={step === "result"} onTap={tap} onBox={step === "focus" ? drag : undefined} onCancel={undrag}>
        {box && step === "focus" && <i className="box" style={{ left: `${100 * box[0]}%`, top: `${100 * box[1]}%`, width: `${100 * (box[2] - box[0])}%`, height: `${100 * (box[3] - box[1])}%` }} />}</Picture>}
      {(step === "opening" || step === "mixing") && !error && <div className="veil"><div className="spinner" /><p>{step === "opening" ? "Looking at your photo…" : say + "…"}</p>{step === "mixing" && <button className="btn small" onClick={() => mixer.cancel()}>Cancel</button>}</div>}
      {error && <div className="veil" role="alert"><p>{error}</p><button className="btn" onClick={() => step === "opening" ? onClose(false) : setError("")}>{step === "opening" ? "Close" : "OK"}</button></div>}
    </div>

    {step === "focus" && <div className="panel">
      <p><b>{mask ? "The lit area counts most" : "The whole picture counts equally"}</b><small>{mask ? `${Math.round(100 * F.share(mask))}% of the picture. Tap to add a spot, or drag a box around your subject${box ? "; drag the box to move it" : ""}.` : "Tap your subject, or drag a box around it, to make it count more."}</small></p>
      <div className="row"><button className="btn" disabled={!mask} onClick={() => { clearBox(); setMask(null); }}>No focus</button><button className="btn" disabled={!suggested || mask === suggested} onClick={() => { clearBox(); setMask(suggested); }}>Suggested</button><button className="btn primary grow" onClick={() => setSetup(true)}>Continue</button></div></div>}

    {step === "result" && mix && <div className="panel result">
      {recipe ? <div className="recipe">
        <div className="row top"><Color c={recipe.target} label="In the photo" /><Icon d="M5 12h14M13 6l6 6-6 6" /><Color c={recipe.rgb} label="Your mix" /><button className="icon quiet" aria-label="Close the recipe" onClick={() => setSel(-1)}><Icon d={icons.close} /></button></div>
        <div className="parts">{recipe.parts.map(([n, t]) => <span key={t} className="chip"><b>{n}</b><Swatch c={color(t)} size={20} round />{label(t)}</span>)}</div>
        <small className="quiet">{recipe.parts.length > 1 ? "Parts by volume. " : "Straight from the tube. "}{recipe.aim ? "Adjusted from the photo's color." : recipe.dE < 1.5 ? "A very close match." : recipe.dE < 3 ? "A close match." : "The nearest these tubes can reach."}</small>
        {adjuster}
      </div> : <>
        <p><b>{adj ? "Adjusted from the match" : verdict(mix.difference)}</b><small>{mix.tubes.length} tubes, {mix.recipes.length} colors. Tap the picture for a recipe; pinch or double-tap to zoom.</small></p>
        <div className="tubes">{mix.tubes.map(t => <span key={t} className="tube"><Swatch c={color(t)} size={36} /><small>{label(t)}</small></span>)}</div>
        {/* Every mixed color, dark to light: the same recipes as tapping the picture, reachable without it. */}
        <div className="colors" role="list" aria-label="Mixed colors">{shades.map(k => <button key={k} role="listitem" aria-label={`Color ${hex(mix.recipes[k].rgb)}, ${Math.round(100 * mix.recipes[k].share)}% of the picture: show its recipe`} style={{ background: hex(mix.recipes[k].rgb) }} onClick={() => setSel(k)} />)}</div>
        {adjuster}
        <div className="row"><button className="btn grow" onPointerDown={() => show(0)} onPointerUp={() => show(1)} onPointerLeave={() => show(1)} onPointerCancel={() => show(1)} onKeyDown={e => (e.key === " " || e.key === "Enter") && show(0)} onKeyUp={() => show(1)} onBlur={() => show(1)}>Hold to see the photo</button>
          <button className="btn" disabled={!G} onClick={() => setSetup(true)}><Icon d={icons.sliders} />Change</button></div></>}
    </div>}

    <Sheet open={setup} onClose={() => setSetup(false)} title="What to mix from">
      <div className="seg" role="tablist"><button role="tab" aria-selected={settings.source === "inventory"} onClick={() => setSettings({ ...settings, source: "inventory" })}>My paints <small>{owned.length}</small></button><button role="tab" aria-selected={settings.source === "palette"} onClick={() => setSettings({ ...settings, source: "palette" })}>A palette</button></div>
      {settings.source === "inventory" ? <p className="quiet">{owned.length ? `The app picks the best ${Math.min(settings.tubes, owned.length)} of your ${owned.length} paints for this picture.` : "You have no paints yet. Add some under Paints, or use a known palette."}</p>
        : !palette ? <p className="quiet">No palettes are left. Make one under Palettes, or mix from your paints.</p>
        : <><div className="palettes">{offered.map(p => { const ids = p.sets[brand] || Object.values(p.sets)[0]; return <button key={p.name} className={"pal" + (p.name === palette.name ? " on" : "")} aria-pressed={p.name === palette.name} onClick={() => setSettings({ ...settings, palette: p.name, brand })}><b>{p.name}</b><span className="dots">{ids.map(i => <Swatch key={i} c={P.rgb[i]} size={18} round />)}</span><small>{p.about}</small></button>; })}</div>
          <div className="field">{brands.length > 1 ? <label className="row">Brand<select value={brand} onChange={e => setSettings({ ...settings, brand: e.target.value })}>{brands.map(b => <option key={b} value={b}>{maker(P, b)}</option>)}</select></label> : <span />}
            <button className="link" onClick={() => toast(`Removed “${palette.name}”`, dropPalette(palette.name))}>Remove “{palette.name}”</button></div></>}
      {/* Keep the tubes of the mix on screen as a palette of your own, right here. */}
      {step === "result" && mix && mix.tubes.every(t => t >= 0) && <form className="keep" onSubmit={e => { e.preventDefault(); const no = putPalette(title, mix.tubes); toast(no || `Saved “${title.trim()}” to your palettes`); if (!no) setTitle(""); }}>
        <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Name these tubes to keep them as a palette" aria-label="Palette name" enterKeyHint="done" maxLength={40} /><button className="btn small" disabled={!title.trim()}>Keep</button></form>}
      <div className="field">Colors to mix<Stepper label="colors" value={settings.colors} min={5} max={limits.colors} onChange={v => setSettings({ ...settings, colors: v })} /></div>
      <div className="field">Most tubes on the palette<Stepper label="tubes" value={settings.tubes} min={2} max={MAX_PALETTE} onChange={v => setSettings({ ...settings, tubes: v })} /></div>
      <button className="btn primary wide" disabled={!own.length} onClick={() => run({ ...settings, brand }, own)}>Mix colors</button>
      {step === "result" && G && <button className="btn wide" onClick={() => { setSetup(false); setSel(-1); setStep("focus"); }}>Change the focus first</button>}
    </Sheet>
    <Sheet open={leaving} onClose={() => setLeaving(false)} title="Leave without saving?">
      <p className="quiet">This palette and its recipes have not been saved.</p>
      <div className="row"><button className="btn grow" onClick={() => setLeaving(false)}>Keep working</button><button className="btn grow" onClick={() => onClose(false)}>Discard</button></div>
    </Sheet>
  </section>;
}
