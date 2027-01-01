// Paintings: everything you have mixed and saved, and the way into a new one.
import { useEffect, useState } from "react";
import { paintings, type Kept, type Painting } from "../core/store";
import { useApp } from "../state";
import { SAMPLES, sampleFile } from "../samples";
import { Icon, icons, PhotoButton, Swatch, toast } from "./bits";

export function Home({ onNew, onOpen, stamp }: { onNew: (f: File) => void; onOpen: (p: Painting) => void; stamp: number }) {
  const { P, byKey } = useApp(), [all, setAll] = useState<Painting[] | null>(null);
  useEffect(() => { paintings.all().then(setAll, () => setAll([])); }, [stamp]);
  // Deleting happens where the painting is, at once; the message offers the way back.
  const load = () => paintings.all().then(setAll, () => {});
  const drop = (p: Painting) => paintings.remove(p.id).then(() => { setAll(a => a && a.filter(x => x.id !== p.id)); toast(`Deleted “${p.name}”`, () => { paintings.save(p).then(load, () => toast("Could not bring it back")); }); }, e => toast(`Could not delete: ${e?.message || e}`));
  const start = <div className="duo"><PhotoButton camera className="btn primary" onPick={onNew}><Icon d={icons.camera} />Take a photo</PhotoButton><PhotoButton className="btn" onPick={onNew}><Icon d={icons.photos} />Choose a photo</PhotoButton></div>;
  const samples = <div className="samples"><h3>Or start from a sample</h3><div className="strip">{SAMPLES.map(s => <button key={s.file} aria-label={`Sample: ${s.title}`} onClick={() => sampleFile(s.file).then(onNew, e => toast(String(e.message || e)))}><img src={`/samples/${s.file}-small.jpg`} alt="" loading="lazy" /><b>{s.title}</b>{s.by && <small>{s.by}</small>}</button>)}</div></div>;
  return <section className="screen">
    <header className="bar"><h1>Paintings</h1></header>
    {/* Nothing below the title until the saved paintings are known, so the screen does not jump at launch. */}
    {!all ? null : all.length === 0 ? <div className="empty hero">
      <div className="dabs big">{[[32, 44, 86], [201, 98, 54], [232, 196, 120], [246, 242, 232], [86, 110, 78]].map((c, i) => <i key={i} style={{ background: `rgb(${c})` }} />)}</div>
      <h2>From a photo to a palette</h2>
      <ol><li><span><b>Pick a photo</b> you want to paint.</span></li><li><span><b>Confirm the focus</b>, the part that matters most.</span></li><li><span><b>Get your palette</b>: a few tubes and a recipe for every color.</span></li></ol>{start}{samples}</div>
      : <>{start}{samples}<div className="cards">{all.map(p => <div key={p.id} className="cardwrap"><button className="card" onClick={() => onOpen(p)}>
        <img src={p.thumb} alt="" style={{ aspectRatio: `${p.w} / ${p.h}` }} /><span><b>{p.name}</b><small>{new Date(p.created).toLocaleDateString(undefined, { day: "numeric", month: "short" })} · {p.mix.tubes.length} tubes</small>
          <span className="dots">{p.mix.tubes.map(t => { const k = p.paints[t] as Kept | string | undefined, now = byKey.get(typeof k === "string" ? k : k?.key || ""); return <Swatch key={t} c={now !== undefined ? P.rgb[now] : typeof k === "object" ? k.rgb : [128, 128, 128]} size={14} round />; })}</span></span></button><button className="icon del" aria-label={`Delete ${p.name}`} onClick={() => drop(p)}><Icon d={icons.trash} /></button></div>)}</div></>}
  </section>;
}
