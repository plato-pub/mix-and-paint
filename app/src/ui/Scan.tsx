// Scanning tubes: one photo, many paints. The phone outlines every tube, reads each label and proposes a paint; the list fills in
// as the labels are read. Confident matches are already ticked, so adding a tableful of tubes is: look, fix the odd one, add.
import { useEffect, useMemo, useRef, useState } from "react";
import { base64 } from "../core/bytes";
import { loadPhoto, type Photo } from "../photo";
import { plausible, sure, type Match } from "../core/matcher";
import { native, type Tube } from "../native";
import type { RGB } from "../core/types";
import { useApp } from "../state";
import { Icon, icons, maker, PaintRow, PhotoButton, Sheet, Swatch, toast } from "./bits";

/** `mine`: the user has set this row by hand, so later automatic updates leave it alone. */
interface Found { tube: Tube; reading: boolean; matches: Match[]; paint: number; on: boolean; firm?: boolean; text: string; lines: string[]; swatch: RGB | null; mine?: boolean }

export function Scan({ file, onAnother, onClose }: { file: File; onAnother: (f: File) => void; onClose: () => void }) {
  const { P, owned, add, matcher } = useApp(), [photo, setPhoto] = useState<Photo | null>(null), [found, setFound] = useState<Found[] | null>(null), [error, setError] = useState(""), [edit, setEdit] = useState(-1), [q, setQ] = useState(""), [added, setAdded] = useState(0), [showUnread, setShowUnread] = useState(false), has = useMemo(() => new Set(owned), [owned]), run = useRef(0), url = useRef("");
  useEffect(() => { const me = ++run.current; setPhoto(null); setFound(null); setError(""); setAdded(0);
    (async () => {
      const ph = await loadPhoto(file, 2048); url.current = ph.url; if (me !== run.current) return; setPhoto(ph);
      await native.setImage("tubes", await base64(ph.blob)); const raw = await native.detectTubes("tubes"), tall = raw.map(t => t.box[3]).sort((a, b) => a - b)[raw.length >> 1] || 1, row = (t: Tube) => Math.round((t.box[1] + t.box[3] / 2) / tall);   // reading order: rows of about one tube height, left to right
      const tubes = raw.sort((a, b) => row(a) - row(b) || a.box[0] - b.box[0]); if (me !== run.current) return;
      setFound(tubes.map(tube => ({ tube, reading: true, matches: [], paint: -1, on: false, text: "", lines: [], swatch: null })));
      const offer = (lines: string[], swatch: RGB | null, prefer?: string) => { const matches = matcher.rank(lines, swatch, 5, prefer).filter(plausible), best = matches[0]; return { matches, paint: best ? best.paint : -1, on: sure(matches) && !has.has(best.paint), firm: sure(matches) }; };
      let next = 0; const worker = async () => { while (next < tubes.length && me === run.current) { const i = next++, r = await native.readTube("tubes", tubes[i].box).catch(() => ({ lines: [], swatch: null, ms: 0 })), o = offer(r.lines, r.swatch);
        if (me === run.current) setFound(f => f && f.map((x, j) => j !== i ? x : { ...x, ...(x.mine ? {} : o), matches: o.matches, reading: false, lines: r.lines, swatch: r.swatch, text: r.lines.slice(0, 4).join(" · ") })); } };
      await Promise.all([worker(), worker()]);
      // Tubes photographed together are mostly one brand: where a label's brand could not be read, lean toward the brand the others show.
      if (me === run.current) setFound(f => { if (!f) return f; const votes = new Map<string, number>(); for (const x of f) { const m = x.matches[0]; if (m && m.brand >= 0.5) votes.set(P.brand[m.paint], (votes.get(P.brand[m.paint]) || 0) + 1); }
        const top = [...votes].sort((a, b) => b[1] - a[1])[0]; return top && top[1] >= 2 ? f.map(x => x.mine || x.matches[0]?.brand >= 0.5 ? x : { ...x, ...offer(x.lines, x.swatch, top[0]) }) : f; });
    })().catch(e => me === run.current && setError(String(e.message || e)));
    return () => { run.current++; if (url.current) URL.revokeObjectURL(url.current); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);
  // To add: the ticked paints that are not yours yet, each once.
  const chosen = [...new Set((found || []).filter(f => f.on && f.paint >= 0 && !has.has(f.paint)).map(f => f.paint))], reading = (found || []).filter(f => f.reading).length, set = (i: number, patch: Partial<Found>) => setFound(f => f && f.map((x, j) => j === i ? { ...x, ...patch, mine: true } : x));
  const unread = (found || []).filter(f => !f.reading && f.paint < 0).length;
  const crop = (t: Tube) => ({ backgroundImage: `url(${photo!.url})`, backgroundSize: `${100 / t.box[2]}% ${100 / t.box[3]}%`, backgroundPosition: `${100 * t.box[0] / Math.max(1e-6, 1 - t.box[2])}% ${100 * t.box[1] / Math.max(1e-6, 1 - t.box[3])}%` });
  const e = edit >= 0 && found ? found[edit] : null, options = e ? (q.trim().length >= 2 ? matcher.rank([q], null, 8) : e.matches) : [];
  return <section className="screen scan">
    <header className="bar"><button className="icon" aria-label="Close" onClick={onClose}><Icon d={icons.close} /></button><h1>Scan tubes</h1></header>
    {photo && <div className="scan-photo" style={{ aspectRatio: `${photo.w} / ${photo.h}` }}><img src={photo.url} alt="" />
      {found?.map((f, i) => <b key={i} className={f.on ? "on" : ""} style={{ left: `${100 * f.tube.box[0]}%`, top: `${100 * f.tube.box[1]}%`, width: `${100 * f.tube.box[2]}%`, height: `${100 * f.tube.box[3]}%` }}><span>{i + 1}</span></b>)}</div>}
    {error ? <p className="pad">{error}</p> : !found ? <p className="quiet pad pulse">{photo ? "Looking for tubes…" : "Opening the photo…"}</p>
      : found.length === 0 ? <div className="empty"><h2>No tubes found</h2><p>Lay the tubes flat with their labels up, a little apart, and fill the frame.</p></div>
      : <><p className="quiet pad">{reading ? `Reading labels: ${found.length - reading} of ${found.length}` : `${found.length} tube${found.length > 1 ? "s" : ""} found, ${found.length - unread} read. Tap one to change it.`}</p>
        {/* Tubes with a proposal first; the ones whose label could not be read are folded away under one line. */}
        <div className="list">{found.map((f, i) => (f.reading || f.paint >= 0 || showUnread) && <div key={i} className={"found" + (f.on ? " on" : "")} data-read={f.text}>
          <button className="tick" role="checkbox" aria-label={`Add tube ${i + 1}`} aria-checked={f.on && !has.has(f.paint)} disabled={f.paint < 0 || has.has(f.paint)} onClick={() => set(i, { on: !f.on })}><i>{f.on && !has.has(f.paint) && <Icon d={icons.check} />}</i></button>
          <i className="crop" style={crop(f.tube)}><span>{i + 1}</span></i>
          <button className="grow tap" aria-label={`Change tube ${i + 1}`} onClick={() => { setQ(""); setEdit(i); }}>
            {f.reading ? <small className="pulse">Reading the label…</small> : f.paint < 0 ? <><b>Not recognized</b><small>Tap to search for it</small></>
              : <><b><Swatch c={P.rgb[f.paint]} size={16} round /> {P.label[f.paint]}</b><small>{maker(P, P.brand[f.paint])}{has.has(f.paint) ? " · in your paints" : !f.mine && !f.firm ? " · please check" : ""}</small></>}
          </button></div>)}
          {unread > 0 && <button className="found more" onClick={() => setShowUnread(v => !v)}>{showUnread ? "Hide" : "Show"} {unread} tube{unread > 1 ? "s" : ""} whose label could not be read</button>}</div></>}
    {/* Whatever is ticked and not yet yours can be added, as often as needed; with nothing left to add, the way on is another photo or Done. */}
    {found && found.length > 0 && <footer className="dock">{chosen.length ? <button className="btn primary wide" onClick={() => { add(chosen); setAdded(a => a + chosen.length); toast(`Added ${chosen.length} paint${chosen.length > 1 ? "s" : ""}`); }}>Add {chosen.length} paint{chosen.length > 1 ? "s" : ""}</button>
      : <><span className="grow">{reading ? "Reading labels…" : added ? `${added} paint${added > 1 ? "s" : ""} added` : "Nothing to add"}</span><PhotoButton camera className="btn" onPick={onAnother}>Scan more</PhotoButton><button className="btn primary" onClick={onClose}>Done</button></>}</footer>}
    <Sheet open={!!e} onClose={() => setEdit(-1)} title={e ? `Tube ${edit + 1}` : ""}>
      {e && <>{e.text && <p className="quiet read">Read: {e.text}</p>}
        <label className="search"><Icon d={icons.search} /><input value={q} onChange={ev => setQ(ev.target.value)} placeholder="Search by name or brand" autoCapitalize="off" autoCorrect="off" /></label>
        <div className="list">{options.map(m => <PaintRow key={m.paint} P={P} i={m.paint} onClick={() => { set(edit, { paint: m.paint, on: true }); setEdit(-1); }} right={m.paint === e.paint ? <Icon d={icons.check} /> : undefined} />)}
          {options.length === 0 && <p className="quiet pad">Type the name printed on the tube.</p>}</div>
        <button className="btn wide" onClick={() => { set(edit, { paint: -1, on: false }); setEdit(-1); }}>Not a paint I want to add</button></>}
    </Sheet>
  </section>;
}
