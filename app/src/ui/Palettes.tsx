// Palettes: the sets of tubes on offer when mixing. Your own (pick tubes, name them) come first, then the well-known ones.
// Everything happens in place: a palette opens where it is, each change is kept at once, and a removal can be undone from the message.
import { useMemo, useState } from "react";
import { useApp, type Palette } from "../state";
import { Icon, icons, maker, PaintRow, Swatch, toast } from "./bits";

export function Palettes() {
  const { P, palettes, removed, putPalette, dropPalette, restorePalettes, settings, setSettings } = useApp(), [open, setOpen] = useState("");
  const create = () => { let name = "My palette"; for (let n = 2; putPalette(name, []); n++) name = `My palette ${n}`; setOpen(name); };
  const drop = (p: Palette) => { const undo = dropPalette(p.name); if (open === p.name) setOpen(""); toast(`Removed “${p.name}”`, undo); };
  // A rename follows the palette wherever it is in use: the open card and the last mixing choice.
  const rename = (was: string, name: string) => { if (open === was) setOpen(name); if (settings.palette === was) setSettings({ ...settings, palette: name }); };
  return <section className="screen">
    <header className="bar"><h1>Palettes</h1><span className="count">{palettes.length}</span><span className="grow" /><button className="btn small primary" onClick={create}><Icon d={icons.plus} />New</button></header>
    <div className="pals">
      {palettes.map(p => <div key={p.name} className={"palcard" + (open === p.name ? " open" : "")}>
        <div className="row head tap" role="button" tabIndex={0} aria-expanded={open === p.name} onClick={() => setOpen(open === p.name ? "" : p.name)} onKeyDown={e => e.key === "Enter" && setOpen(open === p.name ? "" : p.name)}>
          <div className="grow"><b>{p.name}</b><small>{p.about}</small><span className="dots">{Object.values(p.sets)[0].map(i => <Swatch key={i} c={P.rgb[i]} size={18} round />)}</span></div>
          <button className="icon quiet" aria-label={`Remove ${p.name}`} onClick={e => { e.stopPropagation(); drop(p); }}><Icon d={icons.trash} /></button></div>
        {open === p.name && (p.mine ? <Editor p={p} onRename={rename} /> : <div className="sets">{Object.entries(p.sets).map(([brand, ids]) => <p key={brand}><b>{maker(P, brand)}</b><small>{ids.map(i => P.label[i]).join(", ")}</small></p>)}</div>)}
      </div>)}
      {palettes.length === 0 && <p className="quiet pad">No palettes. Tap New to make one from your tubes.</p>}
      {removed > 0 && <button className="link pad" onClick={restorePalettes}>Bring back {removed} removed palette{removed > 1 ? "s" : ""}</button>}
    </div>
  </section>;
}

/** One of your palettes, open: its name, its tubes (tap one to take it out), and paints to add: yours first, any paint by name. */
function Editor({ p, onRename }: { p: Palette; onRename: (was: string, name: string) => void }) {
  const { P, owned, matcher, putPalette } = useApp(), ids = p.sets[""], [name, setName] = useState(p.name), [q, setQ] = useState(""), [wrong, setWrong] = useState("");
  const found = useMemo(() => q.trim().length >= 2 ? matcher.rank([q], null, 8).map(m => m.paint) : [], [q, matcher]), spare = owned.filter(i => !ids.includes(i));
  const set = (next: number[]) => putPalette(p.name, next, p.name);
  const title = () => { const to = name.trim(); if (to === p.name) return setWrong(""); const no = putPalette(to, ids, p.name); if (no) { setWrong(no); setName(p.name); } else { setWrong(""); onRename(p.name, to); } };
  return <div className="editor">
    <input className="name" value={name} onChange={e => setName(e.target.value)} onBlur={title} onKeyDown={e => e.key === "Enter" && e.currentTarget.blur()} aria-label="Palette name" placeholder="Palette name" enterKeyHint="done" maxLength={40} />
    {wrong && <small className="warn" role="alert">{wrong}</small>}
    <div className="parts">{ids.map(i => <button key={i} className="chip" aria-label={`Take out ${P.label[i]}`} onClick={() => set(ids.filter(x => x !== i))}><Swatch c={P.rgb[i]} size={20} round /><span>{P.label[i]}<small>{maker(P, P.brand[i])}</small></span><Icon d={icons.close} /></button>)}
      {ids.length === 0 && <small className="quiet">No tubes yet. Add some below.</small>}</div>
    <label className="search"><Icon d={icons.search} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Add any paint by name" enterKeyHint="search" autoCapitalize="off" autoCorrect="off" />{q && <button className="icon" aria-label="Clear" onClick={() => setQ("")}><Icon d={icons.close} /></button>}</label>
    {q.trim().length >= 2 ? <div className="list">{found.length === 0 && <p className="quiet pad">No paint matches “{q}”.</p>}
      {found.map(i => <PaintRow key={i} P={P} i={i} right={ids.includes(i) ? <span className="tag">In</span> : <button className="btn small" onClick={() => set([...ids, i])}>Add</button>} />)}</div>
      : spare.length > 0 && <><h3>From your paints</h3><div className="parts">{spare.map(i => <button key={i} className="chip add" aria-label={`Add ${P.label[i]}`} onClick={() => set([...ids, i])}><Swatch c={P.rgb[i]} size={20} round /><span>{P.label[i]}<small>{maker(P, P.brand[i])}</small></span><Icon d={icons.plus} /></button>)}</div></>}
  </div>;
}
