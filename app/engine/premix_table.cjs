// A premix table: every recipe a palette can make in fixed steps (10% or 5%; at most `most` paints, four by default), mixed once, colours kept.
// After that, "which mix gives this colour?" is a scan for the nearest stored colour: no search.
// Usage: node premix_table.cjs POOL.json [N]   -> size, build time, lookup time and accuracy for 10% and 5% steps, against the search
// --- shared with the phone page: start
const PM = (() => {
  const A = [[.4122214708, .5363325363, .0514459929], [.2119034982, .6806995451, .1073969566], [.0883024619, .2817188376, .6299787005]], Bm = [[.2104542553, .793617785, -.0040720468], [1.9779984951, -2.428592205, .4505937099], [.0259040371, .7827717662, -.808675766]];
  const layouts = {}, choose = (n, k) => { let r = 1; for (let i = 0; i < k; i++) r = r * (n - i) / (i + 1); return Math.round(r); };
  // steps = 'parts': amounts are 1, 2, 4, 8 or 16 parts of each paint (the way a painter measures) instead of even percentage steps.
  const LEVELS = [1, 2, 4, 8, 16], gcd = (a, b) => b ? gcd(b, a % b) : a, partsOf = {};
  const parts = k => { if (!partsOf[k]) { const seen = new Set(), out = [], go = cur => { if (cur.length === k) { const g = cur.reduce(gcd), key = cur.map(v => v / g).join(); if (!seen.has(key)) { seen.add(key); out.push(cur.slice()); } return; } for (const v of LEVELS) go([...cur, v]); }; go([]); partsOf[k] = out; } return partsOf[k]; };
  const count = (n, steps, most = 4) => { let t = 0; for (let k = 1; k <= Math.min(most, n); k++) t += choose(n, k) * (steps === 'parts' ? parts(k).length : choose(steps - 1, k - 1)); return t; };
  function layout(n, steps, most = 4) { // which paints and how many steps of each, for every recipe; shared by all palettes of n paints
    const key = n + '/' + steps + '/' + most; if (layouts[key]) return layouts[key];
    const rows = count(n, steps, most), idx = new Uint8Array(rows * 4), w = new Uint8Array(rows * 4); let r = 0;
    for (let k = 1; k <= Math.min(most, n); k++) {
      const cs = steps === 'parts' ? parts(k) : [], comp = (left, cur) => { if (cur.length === k - 1) { cs.push([...cur, left]); return; } for (let v = 1; v <= left - (k - cur.length - 1); v++) comp(left - v, [...cur, v]); }; if (steps !== 'parts') comp(steps, []);
      const pick = (start, cur) => { if (cur.length === k) { for (const c of cs) { for (let i = 0; i < k; i++) { idx[r * 4 + i] = cur[i]; w[r * 4 + i] = c[i]; } r++; } return; } for (let i = start; i < n; i++) pick(i + 1, [...cur, i]); }; pick(0, []);
    }
    return layouts[key] = { rows, idx, w };
  }
  const dec = v => (v /= 255) > .04045 ? Math.pow((v + .055) / 1.055, 2.4) : v / 12.92, clip = v => v < 0 ? 0 : v > 1 ? 1 : v;
  function okl(r, g, b, o, at) { const l = Math.cbrt(A[0][0] * r + A[0][1] * g + A[0][2] * b), m = Math.cbrt(A[1][0] * r + A[1][1] * g + A[1][2] * b), s = Math.cbrt(A[2][0] * r + A[2][1] * g + A[2][2] * b); o[at] = Bm[0][0] * l + Bm[0][1] * m + Bm[0][2] * s; o[at + 1] = Bm[1][0] * l + Bm[1][1] * m + Bm[1][2] * s; o[at + 2] = Bm[2][0] * l + Bm[2][1] * m + Bm[2][2] * s; }
  function build(D, own, steps, most = 4) { // mix every recipe once; keep its colour (OKLab, three numbers)
    const n = own.length, L = layout(n, steps, most), K = new Float64Array(n * 12), S = new Float64Array(n * 12), M = Float64Array.from(D.M.flat()), col = new Float32Array(L.rows * 3), idx = L.idx, w = L.w;
    for (let i = 0; i < n; i++) for (let b = 0; b < 12; b++) { K[i * 12 + b] = D.K[own[i]][b]; S[i * 12 + b] = D.S[own[i]][b]; }
    for (let r = 0; r < L.rows; r++) {
      const a = r * 4, i0 = idx[a] * 12, i1 = idx[a + 1] * 12, i2 = idx[a + 2] * 12, i3 = idx[a + 3] * 12, w0 = w[a], w1 = w[a + 1], w2 = w[a + 2], w3 = w[a + 3]; let R = D.off[0], G = D.off[1], Bl = D.off[2];
      for (let b = 0; b < 12; b++) { const k = w0 * K[i0 + b] + w1 * K[i1 + b] + w2 * K[i2 + b] + w3 * K[i3 + b], s = w0 * S[i0 + b] + w1 * S[i1 + b] + w2 * S[i2 + b] + w3 * S[i3 + b], q = k / s, x = 1 / (1 + q + Math.sqrt(q * q + 2 * q)); R += x * M[b * 3]; G += x * M[b * 3 + 1]; Bl += x * M[b * 3 + 2]; }
      okl(clip(R), clip(G), clip(Bl), col, r * 3);
    }
    return { own, steps, rows: L.rows, idx, w, col, bytes: col.byteLength, layoutBytes: idx.byteLength + w.byteLength };
  }
  const tk = new Float64Array(3);
  function nearest(T, target) { // the stored colour closest to the target: one pass over the table
    okl(dec(target[0]), dec(target[1]), dec(target[2]), tk, 0); const col = T.col, a = tk[0], b = tk[1], c = tk[2]; let best = 1e9, at = 0;
    for (let r = 0, p = 0; r < T.rows; r++, p += 3) { const x = col[p] - a, y = col[p + 1] - b, z = col[p + 2] - c, d = x * x + y * y + z * z; if (d < best) { best = d; at = r; } }
    return at;
  }
  function recipe(T, r) { const ids = [], parts = []; for (let i = 0; i < 4; i++) if (T.w[r * 4 + i]) { ids.push(T.own[T.idx[r * 4 + i]]); parts.push(T.w[r * 4 + i]); } return { ids, parts }; }
  const forget = () => { for (const k in layouts) delete layouts[k]; };
  return { count, layout, build, nearest, recipe, forget };
})();
// --- shared with the phone page: end
if (typeof module !== 'undefined' && require.main === module) {
  const HERE = require('path').dirname(process.argv[1]);   // the folder the script was started from: the paint data sits there, not beside this file
  const fs = require('fs'), D = JSON.parse(fs.readFileSync(HERE + '/model.json')), E = require('./engine.cjs')(D), P = JSON.parse(fs.readFileSync(process.argv[2])).slice(0, +process.argv[3] || 1000);
  const ms = f => { const t0 = process.hrtime.bigint(); const v = f(); return [Number(process.hrtime.bigint() - t0) / 1e6, v]; }, mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  for (const n of [6, 12]) for (const s of [10, 20]) console.log(`${n} paints, ${100 / s}% steps: ${PM.count(n, s).toLocaleString()} recipes, colours ${(PM.count(n, s) * 12 / 1e6).toFixed(1)} MB, layout ${(PM.count(n, s) * 8 / 1e6).toFixed(1)} MB`);
  for (const p of P.slice(0, 30)) { const T = PM.build(D, p.own, 10); PM.nearest(T, p.target); }
  const out = {};
  for (const steps of [10, 20]) for (const p of P) {
    const g = p.own.length <= 6 ? '3 to 6 paints' : p.own.length <= 11 ? '7 to 11 paints' : '12 paints', b = (out[steps + '|' + g] = out[steps + '|' + g] || { build: [], look: [], dE: [], search: [], rows: 0 });
    const [tb, T] = ms(() => PM.build(D, p.own, steps)), [tl, r] = ms(() => PM.nearest(T, p.target)), x = PM.recipe(T, r); b.build.push(tb); b.look.push(tl); b.rows += T.rows; b.dE.push(E.gap(E.key(p.target), E.key(E.rgb(x.ids, x.parts)))); b.search.push(p.dE);
  }
  for (const [k, b] of Object.entries(out)) { const [s, g] = k.split('|'); console.log(`${100 / s}% steps, ${g} (${b.dE.length} problems, ${Math.round(b.rows / b.dE.length).toLocaleString()} recipes): build ${mean(b.build).toFixed(1)} ms | lookup ${mean(b.look).toFixed(2)} ms | difference ${mean(b.dE).toFixed(2)} (within 1: ${Math.round(100 * b.dE.filter(v => v < 1).length / b.dE.length)}%) | search ${mean(b.search).toFixed(2)} (within 1: ${Math.round(100 * b.search.filter(v => v < 1).length / b.search.length)}%)`); }
  const all = s => Object.entries(out).filter(([k]) => k.startsWith(s + '|')).flatMap(([, b]) => b.dE), se = Object.entries(out).filter(([k]) => k.startsWith('10|')).flatMap(([, b]) => b.search);
  console.log(`all ${se.length} problems: search ${mean(se).toFixed(2)} | 10% table ${mean(all(10)).toFixed(2)} | 5% table ${mean(all(20)).toFixed(2)}`);
}
