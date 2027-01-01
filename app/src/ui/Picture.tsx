// The picture on screen: sized to fit, zoomed and panned with two fingers (or the wheel), and reporting taps and one-finger drags
// in picture coordinates (fractions). The pixels themselves come from Stage (the GPU).
//   zoom on   pinch and wheel zoom, drag pans when zoomed, double tap zooms in and out; a single tap is reported after the
//             double-tap window, so a double tap never also counts as a tap
//   zoom off  the view returns to fit; a tap is reported at once; a drag is reported through onBox
// Only touches that start on the picture itself count, and a cancelled touch (a system gesture) reports nothing.
import { useEffect, useImperativeHandle, useRef, forwardRef } from "react";
import { Stage } from "./stage";

export interface PictureProps { w: number; h: number; zoom?: boolean; onTap?: (x: number, y: number) => void; onBox?: (x0: number, y0: number, x1: number, y1: number, done: boolean) => void; onCancel?: () => void; children?: React.ReactNode }
const DOUBLE = 280;   // ms between the taps of a double tap
export const Picture = forwardRef<Stage | null, PictureProps>(function Picture({ w, h, zoom, onTap, onBox, onCancel, children }, ref) {
  const frame = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), stage = useRef<Stage | null>(null), view = useRef({ k: 1, x: 0, y: 0 });
  useImperativeHandle(ref, () => (stage.current ??= new Stage(canvas.current!)), []);
  useEffect(() => { const s = stage.current ??= new Stage(canvas.current!); return () => { s.dispose(); stage.current = null; }; }, []);
  useEffect(() => { const fit = () => { const f = frame.current; if (!f || !inner.current) return; const k = Math.min(f.clientWidth / w, f.clientHeight / h), cw = w * k, ch = h * k; Object.assign(inner.current.style, { width: cw + "px", height: ch + "px" }); stage.current?.resize(cw * Math.min(2, view.current.k), ch * Math.min(2, view.current.k)); };
    fit(); const ro = new ResizeObserver(fit); ro.observe(frame.current!); return () => ro.disconnect(); }, [w, h]);
  useEffect(() => {
    const el = frame.current!, box = inner.current!, pts = new Map<number, { x: number; y: number }>(), v = view.current;
    let start: { id: number; x: number; y: number; moved: boolean } | null = null, pinch: { d: number; k: number; cx: number; cy: number; x: number; y: number } | null = null, last: { t: number; x: number; y: number } | null = null, pending = 0;
    const apply = () => { const f = el.getBoundingClientRect(), mx = Math.max(0, (box.offsetWidth * v.k - f.width) / 2), my = Math.max(0, (box.offsetHeight * v.k - f.height) / 2); v.x = Math.max(-mx, Math.min(mx, v.x)); v.y = Math.max(-my, Math.min(my, v.y)); box.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.k})`; };
    const sharpen = () => stage.current?.resize(box.offsetWidth * Math.min(2, v.k), box.offsetHeight * Math.min(2, v.k));
    const glide = () => { box.style.transition = "transform .25s ease"; apply(); setTimeout(() => { box.style.transition = ""; sharpen(); }, 260); };
    if (!zoom && v.k !== 1) { Object.assign(v, { k: 1, x: 0, y: 0 }); glide(); }   // leaving the zoomable step: back to fit
    const rect = () => canvas.current!.getBoundingClientRect(), on = (e: { clientX: number; clientY: number }) => { const r = rect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
    const at = (e: { clientX: number; clientY: number }) => { const r = rect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))] as const; };
    const seed = () => { const [a, b] = [...pts.values()]; pinch = { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), k: v.k, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, x: v.x, y: v.y }; };
    const down = (e: PointerEvent) => { try { el.setPointerCapture(e.pointerId); } catch { /* a pointer the browser does not know (a test's) */ } pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) start = on(e) ? { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false } : null;
      else if (zoom) { if (start?.moved && onBox) onCancel?.(); start = null; seed(); } };   // more fingers: a pinch, measured afresh from the first two
    const move = (e: PointerEvent) => { const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (pinch && pts.size >= 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), k = Math.max(1, Math.min(6, pinch.k * d / pinch.d)), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, f = el.getBoundingClientRect(), ox = pinch.cx - f.left - f.width / 2, oy = pinch.cy - f.top - f.height / 2;
        v.x = cx - pinch.cx + ox - (ox - pinch.x) * k / pinch.k; v.y = cy - pinch.cy + oy - (oy - pinch.y) * k / pinch.k; v.k = k; apply(); return; }
      if (!start || e.pointerId !== start.id) return; if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) start.moved = true; if (!start.moved) return;
      if (onBox) { const [x0, y0] = at({ clientX: start.x, clientY: start.y }), [x1, y1] = at(e); onBox(x0, y0, x1, y1, false); } else if (zoom && v.k > 1) { v.x += dx; v.y += dy; apply(); } };
    const lift = (e: PointerEvent) => { pts.delete(e.pointerId); if (!pinch) return false; if (pts.size >= 2) seed(); else { pinch = null; sharpen(); } return true; };
    const up = (e: PointerEvent) => { if (lift(e) || !start || e.pointerId !== start.id) return; const s = start; start = null;
      if (s.moved) { if (onBox) { const [x0, y0] = at({ clientX: s.x, clientY: s.y }), [x1, y1] = at(e); onBox(x0, y0, x1, y1, true); } return; }
      const [x, y] = at(e); if (!zoom) return onTap?.(x, y);
      if (last && e.timeStamp - last.t < DOUBLE && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 40) { clearTimeout(pending); last = null;
        if (v.k > 1) Object.assign(v, { k: 1, x: 0, y: 0 }); else { const f = el.getBoundingClientRect(); v.k = 2.5; v.x = (f.left + f.width / 2 - e.clientX) * 1.5; v.y = (f.top + f.height / 2 - e.clientY) * 1.5; } glide(); return; }
      last = { t: e.timeStamp, x: e.clientX, y: e.clientY }; pending = window.setTimeout(() => { last = null; onTap?.(x, y); }, DOUBLE); };
    const cancel = (e: PointerEvent) => { const dragging = start?.moved; if (!lift(e) && dragging && onBox) onCancel?.(); start = null; };
    const wheel = (e: WheelEvent) => { if (!zoom) return; e.preventDefault(); const k = Math.max(1, Math.min(6, v.k * Math.exp(-e.deltaY * 0.002))), f = el.getBoundingClientRect(), ox = e.clientX - f.left - f.width / 2, oy = e.clientY - f.top - f.height / 2; v.x = ox - (ox - v.x) * k / v.k; v.y = oy - (oy - v.y) * k / v.k; v.k = k; apply(); sharpen(); };
    el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", cancel); el.addEventListener("wheel", wheel, { passive: false });
    return () => { clearTimeout(pending); el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", cancel); el.removeEventListener("wheel", wheel); };
  }, [zoom, onTap, onBox, onCancel]);
  return <div className="picture" ref={frame}><div className="picture-inner" ref={inner}><canvas ref={canvas} role="img" aria-label="The picture" />{children}</div></div>;
});
