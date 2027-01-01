// Small pieces every screen uses.
import { useEffect, useRef, useState } from "react";
import { hex, type Paints, type RGB } from "../core/types";

export const Swatch = ({ c, size = 28, round }: { c: readonly number[]; size?: number; round?: boolean }) => <i className="swatch" style={{ background: hex(c), width: size, height: size, borderRadius: round ? "50%" : Math.max(5, size / 4.5) }} />;
/** A brand with its series, when the series is known and the brand's name does not already say it. */
export const maker = (P: { series?: Record<string, string> }, brand: string) => { const s = P.series?.[brand]; return s && !brand.toLowerCase().includes(s.split(" ")[0].toLowerCase()) ? `${brand} · ${s}` : brand; };
/** A color with its value: the swatch always sits next to the hex. */
export const Color = ({ c, label }: { c: RGB; label?: string }) => <span className="color"><Swatch c={c} size={34} /><span>{label && <small>{label}</small>}<code>{hex(c)}</code></span></span>;
export const PaintRow = ({ P, i, right, onClick }: { P: Paints; i: number; right?: React.ReactNode; onClick?: () => void }) =>
  <div className={"paint" + (onClick ? " tap" : "")} onClick={onClick} role={onClick ? "button" : undefined} tabIndex={onClick ? 0 : undefined} onKeyDown={onClick && (e => e.key === "Enter" && onClick())}><Swatch c={P.rgb[i]} size={40} /><div className="grow"><b>{P.label[i]}</b><small>{maker(P, P.brand[i])}{P.pig[i] ? " · " + P.pig[i] : ""}</small></div>{right}</div>;

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: React.ReactNode }) {
  const [shown, setShown] = useState(open), box = useRef<HTMLDivElement>(null); useEffect(() => { if (open) setShown(true); else { const t = setTimeout(() => setShown(false), 260); return () => clearTimeout(t); } }, [open]);
  // While open: Escape closes it, and focus moves into it.
  useEffect(() => { if (!open) return; const key = (e: KeyboardEvent) => e.key === "Escape" && onClose(); document.addEventListener("keydown", key); box.current?.focus(); return () => document.removeEventListener("keydown", key); }, [open, onClose]);
  if (!shown) return null;
  return <div className={"sheet-wrap" + (open ? " open" : "")} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={box}><button className="grabber" aria-label="Close" onClick={onClose} />{title && <h2>{title}</h2>}{children}</div></div>;
}
export const Stepper = ({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (v: number) => void; label: string }) =>
  <div className="stepper" role="group" aria-label={label}><button disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={"Fewer " + label}>−</button><output>{value}</output><button disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={"More " + label}>+</button></div>;

/** A slide scale centered on "as it is", from -most to most in whole stops. Only the stops from `lo` to `hi` can be reached: the rest of the track is faint and the thumb stops there. */
export const Scale = ({ low, high, most, value, lo, hi, busy, onChange }: { low: string; high: string; most: number; value: number; lo: number; hi: number; busy?: boolean; onChange: (v: number) => void }) =>
  <div className={"scale" + (busy ? " busy" : "")}><small>{low}</small>
    <input type="range" min={-most} max={most} step={1} value={value} aria-label={`${low} to ${high}`} aria-valuetext={value ? `${value > 0 ? high : low} ${Math.abs(value)}` : "As matched"}
      style={{ "--lo": (lo + most) / (2 * most), "--hi": (hi + most) / (2 * most) } as React.CSSProperties} onChange={e => onChange(Math.max(lo, Math.min(hi, +e.target.value)))} />
    <small>{high}</small></div>;

/** A button that opens the photo library or the camera and hands back the chosen file. (A button that clicks a hidden file input:
 *  this is the form checked by hand on an iPhone, where it brings up the camera permission, the camera and the photo picker.
 *  Laying an invisible file input over the button instead was tried and is worse: on iOS 16 the camera switched on but its screen never appeared.) */
export function PhotoButton({ camera, onPick, children, className }: { camera?: boolean; onPick: (f: File) => void; children: React.ReactNode; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  return <><button className={className} onClick={() => input.current?.click()}>{children}</button>
    <input ref={input} type="file" accept="image/*" capture={camera ? "environment" : undefined} hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onPick(f); }} /></>;
}
let push: (t: string, undo?: () => void) => void = () => {};
/** One short message at the bottom of the screen, with an optional Undo. */
export const toast = (text: string, undo?: () => void) => push(text, undo);
export function Toasts() { const [t, set] = useState<{ text: string; n: number; undo?: () => void } | null>(null); useEffect(() => { push = (text, undo) => set({ text, undo, n: Date.now() }); }, []);
  useEffect(() => { if (!t) return; const x = setTimeout(() => set(null), t.undo ? 5000 : 2600); return () => clearTimeout(x); }, [t]);
  return t ? <div className="toast" key={t.n} role="status">{t.text}{t.undo && <button onClick={() => { t.undo!(); set(null); }}>Undo</button>}</div> : null; }
export const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>;
export const icons = { tube: "M9 3h6v3l2 4v9a2 2 0 01-2 2H9a2 2 0 01-2-2v-9l2-4zM7 14h10", back: "M15 5l-7 7 7 7", plus: "M12 5v14M5 12h14", camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 100-8 4 4 0 000 8z", photos: "M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4", trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13", check: "M5 13l4 4L19 7", close: "M6 6l12 12M18 6L6 18", search: "M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4", palette: "M12 3a9 9 0 100 18c1.5 0 2-1 2-2s-.5-1.5 0-2.5S16 15 18 15a3 3 0 003-3 9 9 0 00-9-9zM7.5 12h.01M9.5 8h.01M14.5 7.5h.01", frame: "M4 4h16v16H4zM8 8h8v8H8z", sliders: "M4 7h10M18 7h2M4 17h4M12 17h8M14 4v6M8 14v6", scan: "M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M8 12h8" };
