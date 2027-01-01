// Three tabs (Paintings, Paints, Palettes) and two full-screen flows that open over them (a painting in the studio, scanning tubes).
// While a flow is open, what lies under it is inert: no touches reach it and assistive tools do not read it.
import { useState } from "react";
import type { Painting } from "./core/store";
import { AppState } from "./state";
import { Icon, icons, Toasts } from "./ui/bits";
import { Home } from "./ui/Home";
import { Palettes } from "./ui/Palettes";
import { Paints } from "./ui/Paints";
import { Scan } from "./ui/Scan";
import { Studio } from "./ui/Studio";

type Flow = { kind: "studio"; file?: File; saved?: Painting; n: number } | { kind: "scan"; file: File; n: number } | null;
export default function App() {
  const [tab, setTab] = useState<"paintings" | "paints" | "palettes">("paintings"), [flow, setFlow] = useState<Flow>(null), [stamp, setStamp] = useState(0), n = Date.now();
  return <AppState>
    <main className={flow ? "under" : ""} inert={!!flow}>{tab === "paintings" ? <Home stamp={stamp} onNew={file => setFlow({ kind: "studio", file, n })} onOpen={saved => setFlow({ kind: "studio", saved, n })} /> : tab === "paints" ? <Paints onScan={file => setFlow({ kind: "scan", file, n })} /> : <Palettes />}</main>
    <nav className="tabs" inert={!!flow}><button aria-current={tab === "paintings"} onClick={() => setTab("paintings")}><Icon d={icons.frame} />Paintings</button><button aria-current={tab === "paints"} onClick={() => setTab("paints")}><Icon d={icons.tube} />Paints</button><button aria-current={tab === "palettes"} onClick={() => setTab("palettes")}><Icon d={icons.palette} />Palettes</button></nav>
    {flow?.kind === "studio" && <div className="flow" key={flow.n}><Studio file={flow.file} saved={flow.saved} refresh={() => setStamp(s => s + 1)} onClose={changed => { setFlow(null); if (changed) { setStamp(s => s + 1); setTab("paintings"); } }} /></div>}
    {flow?.kind === "scan" && <div className="flow" key={flow.n}><Scan file={flow.file} onAnother={file => setFlow({ kind: "scan", file, n: Date.now() })} onClose={() => setFlow(null)} /></div>}
    <Toasts />
  </AppState>;
}
