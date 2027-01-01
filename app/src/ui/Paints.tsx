// Your paints: what you own, grouped by brand. Add by typing a name, or (in the iOS app) by photographing tubes.
import { useMemo, useState } from "react";
import { native } from "../native";
import { useApp } from "../state";
import { Icon, icons, maker, PaintRow, PhotoButton, toast } from "./bits";

export function Paints({ onScan }: { onScan: (f: File) => void }) {
  const { P, owned, add, remove, matcher } = useApp(), [q, setQ] = useState(""), has = useMemo(() => new Set(owned), [owned]);
  const found = useMemo(() => q.trim().length >= 2 ? matcher.rank([q], null, 12) : [], [q, matcher]);
  const groups = useMemo(() => { const g = new Map<string, number[]>(); for (const i of owned) g.set(P.brand[i], [...(g.get(P.brand[i]) || []), i]); return [...g].sort((a, b) => a[0].localeCompare(b[0])); }, [owned, P]);
  return <section className="screen">
    <header className="bar"><h1>Paints</h1>{owned.length > 0 && <span className="count">{owned.length}</span>}</header>
    {native.available && <div className="duo">
      <PhotoButton camera className="btn primary" onPick={onScan}><Icon d={icons.camera} />Scan tubes</PhotoButton>
      <PhotoButton className="btn" onPick={onScan}><Icon d={icons.photos} />From a photo</PhotoButton></div>}
    <label className="search"><Icon d={icons.search} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Add a paint by name or brand" enterKeyHint="search" autoCapitalize="off" autoCorrect="off" />
      {q && <button className="icon" aria-label="Clear" onClick={() => setQ("")}><Icon d={icons.close} /></button>}</label>
    {q.trim().length >= 2 ? <div className="list">
      {found.length === 0 && <p className="quiet pad">No paint matches “{q}”. Try the brand and the color name.</p>}
      {found.map(m => <PaintRow key={m.paint} P={P} i={m.paint} right={has.has(m.paint) ? <span className="tag">Yours</span> : <button className="btn small" onClick={() => { add([m.paint]); toast(`Added ${P.label[m.paint]}`); }}>Add</button>} />)}
    </div> : owned.length === 0 ? <div className="empty">
      <div className="dabs">{[[215, 60, 40], [240, 190, 40], [40, 80, 170], [245, 244, 236]].map((c, i) => <i key={i} style={{ background: `rgb(${c})` }} />)}</div>
      <h2>No paints yet</h2><p>{native.available ? "Photograph your tubes and the app reads the labels. You confirm, it remembers." : "Type a color name above to add the tubes you own."}</p>
      <p className="quiet">You can also mix with a well-known palette without adding anything.</p></div>
      : groups.map(([brand, ids]) => <div key={brand} className="group"><h3>{maker(P, brand)}<small>{ids.length}</small></h3><div className="list">
        {ids.map(i => <PaintRow key={i} P={P} i={i} right={<button className="icon quiet" aria-label={`Remove ${P.label[i]}`} onClick={() => { remove(i); toast(`Removed ${P.label[i]}`, () => add([i])); }}><Icon d={icons.trash} /></button>} />)}</div></div>)}
  </section>;
}
