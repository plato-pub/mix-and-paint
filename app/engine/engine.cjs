// Recipe search on the Kubelka-Munk model. No page code here, so it can be tested in Node and ported to iOS.
function makeEngine(D, O = {}) { // D: {names, K, S, M, off}. O: optional settings, used by review_engine.cjs to compare alternatives
  const UNIT = O.unit || .25, CAP = O.cap || 20, TOP = O.refineTop || 60, COST = O.cost || 1.5, MEASURE = O.measure || 'blend', SETTLE = O.settle === undefined ? 8 : O.settle, VALUE = O.value || 1; // smallest amount, most parts per paint, mixes refined per size, what an extra paint must earn
  // VALUE: how much a light-dark (value) error counts against a hue or chroma error. 1 = the standard measures; 2 = value errors count double.
  const n = D.names.length, B = D.K[0].length, lin = new Float64Array(3);
  const enc = l => 255 * Math.min(1, Math.max(0, l > .0031308 ? 1.055 * Math.pow(l, 1 / 2.4) - .055 : 12.92 * l));
  const dec = v => (v /= 255) > .04045 ? Math.pow((v + .055) / 1.055, 2.4) : v / 12.92;
  function rgb(ids, parts) {
    lin[0] = D.off[0]; lin[1] = D.off[1]; lin[2] = D.off[2];
    for (let b = 0; b < B; b++) {
      let k = 0, s = 0; for (let i = 0; i < ids.length; i++) { k += parts[i] * D.K[ids[i]][b]; s += parts[i] * D.S[ids[i]][b]; }
      const q = k / s, r = 1 / (1 + q + Math.sqrt(q * q + 2 * q)); for (let c = 0; c < 3; c++) lin[c] += r * D.M[b][c];
    }
    return [enc(lin[0]), enc(lin[1]), enc(lin[2])];
  }
  const f = t => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
  function lab(c) {
    const r = dec(c[0]), g = dec(c[1]), b = dec(c[2]);
    const x = f((.4124564 * r + .3575761 * g + .1804375 * b) / .95047), y = f(.2126729 * r + .7151522 * g + .072175 * b), z = f((.0193339 * r + .119192 * g + .9503041 * b) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  // How far apart two colors look. CIEDE2000 is the standard for small differences, but it is unreliable for large ones: for a
  // color the paints cannot reach it prefers a gray to a duller version of the same hue, because a gray pays no hue penalty.
  // OKLab distance handles large differences sensibly. So: CIEDE2000 when the colors are close, OKLab (scaled to read alike)
  // when they are far, blended smoothly in between.
  function ok(c) {
    const r = dec(c[0]), g = dec(c[1]), b = dec(c[2]), l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    return [150 * (.2104542553 * l + .793617785 * m - .0040720468 * s), 150 * (1.9779984951 * l - 2.428592205 * m + .4505937099 * s), 150 * (.0259040371 * l + .7827717662 * m - .808675766 * s)];
  }
  const key = c => ({ l: lab(c), k: ok(c) }); // a color prepared for comparing
  function gap(A, B) { if (MEASURE === 'de') return de(A.l, B.l); const o = Math.hypot(VALUE * (A.k[0] - B.k[0]), A.k[1] - B.k[1], A.k[2] - B.k[2]); if (o > 30 || MEASURE === 'ok') return o; const w = Math.exp(-((o / 8) ** 2)); return w * de(A.l, B.l) + (1 - w) * o; }
  function de(p, q) { // CIEDE2000
    const R = Math.PI / 180, C1 = Math.hypot(p[1], p[2]), C2 = Math.hypot(q[1], q[2]), m7 = ((C1 + C2) / 2) ** 7, G = .5 * (1 - Math.sqrt(m7 / (m7 + 25 ** 7)));
    const a1 = p[1] * (1 + G), a2 = q[1] * (1 + G), c1 = Math.hypot(a1, p[2]), c2 = Math.hypot(a2, q[2]);
    const h = (a, b) => a || b ? (Math.atan2(b, a) / R + 360) % 360 : 0, h1 = h(a1, p[2]), h2 = h(a2, q[2]);
    let dh = h2 - h1; if (!(c1 * c2)) dh = 0; else if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
    const dL = q[0] - p[0], dC = c2 - c1, dH = 2 * Math.sqrt(c1 * c2) * Math.sin(dh / 2 * R), L = (p[0] + q[0]) / 2, C = (c1 + c2) / 2;
    let H = h1 + h2; if (c1 * c2) H = Math.abs(h1 - h2) <= 180 ? H / 2 : (H < 360 ? H + 360 : H - 360) / 2;
    const T = 1 - .17 * Math.cos((H - 30) * R) + .24 * Math.cos(2 * H * R) + .32 * Math.cos((3 * H + 6) * R) - .2 * Math.cos((4 * H - 63) * R);
    const SL = 1 + .015 * (L - 50) ** 2 / Math.sqrt(20 + (L - 50) ** 2), SC = 1 + .045 * C, SH = 1 + .015 * C * T, C7 = C ** 7;
    const RT = -Math.sin(60 * Math.exp(-(((H - 275) / 25) ** 2)) * R) * 2 * Math.sqrt(C7 / (C7 + 25 ** 7));
    return Math.sqrt((VALUE * dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * dC / SC * dH / SH);
  }
  // First pass: whole parts, at most 24 in total, to find promising sets of paints. solve() and refine() then set the amounts.
  const gcd = (a, b) => b ? gcd(b, a % b) : a, STEP = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20], pairs = [], triples = [], quads = [];
  for (const a of STEP) for (const b of STEP) { if (a + b <= 24 && gcd(a, b) === 1 && Math.min(a, b) <= 3) pairs.push([a, b]);
    for (const c of STEP) if (a + b + c <= 24 && gcd(gcd(a, b), c) === 1 && Math.min(a, b, c) <= 2) triples.push([a, b, c]);
    for (const c of STEP) for (const d of STEP) if (a + b + c + d <= 24 && Math.min(a, b, c, d) === 1) quads.push([a, b, c, d]); }
  const d2 = (p, q) => (VALUE * (p[0] - q[0])) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
  function bestParts(ids, list, T) { // best few part lists for one set of paints
    let top = []; for (const p of list) { const e = d2(ok(rgb(ids, p)), T.k); if (top.length < 4 || e < top[3].e) { top.push({ p, e }); top.sort((x, y) => x.e - y.e); top.length = Math.min(4, top.length); } }
    let best = null; for (const t of top) { const c = rgb(ids, t.p), e = gap(T, key(c)); if (!best || e < best.dE) best = { ids: ids.slice(), parts: t.p, rgb: c, dE: e }; } return best;
  }
  function solve(ids, start, T) { // exact proportions: move paint between pairs, in ever smaller amounts, while the match improves
    const sum = start.reduce((a, b) => a + b, 0); let p = start.map(x => x / sum), best = gap(T, key(rgb(ids, p)));
    for (let h = .08; h > 4e-4;) { let ok = false; for (let a = 0; a < p.length; a++) for (let c = 0; c < p.length; c++) if (a !== c && p[a] > h) { const q = p.slice(); q[a] -= h; q[c] += h; const e = gap(T, key(rgb(ids, q))); if (e < best - 1e-4) { best = e; p = q; ok = true; } } if (!ok) h /= 2; }
    return { p, dE: best };
  }
  function refine(r, T) { // then the smallest quarter-part amounts (0.25 to 20) that stay near the exact answer
    if (r.ids.length === 1) return r; const x = solve(r.ids, r.parts, T), top = Math.max(...x.p), tries = [r];
    for (let m = 1; m <= CAP; m++) { const q = x.p.map(v => Math.round(v / top * m / UNIT) * UNIT); if (q.some(v => v < UNIT)) continue; const c = rgb(r.ids, q); tries.push({ ids: r.ids, parts: q, rgb: c, dE: gap(T, key(c)) }); }
    let g = tries.reduce((a, b) => b.dE < a.dE ? b : a); if (g !== r) for (let go = true; go;) { go = false; // nudge the best rounded amounts a quarter part at a time
      for (let i = 0; i < g.parts.length; i++) for (const d of [-UNIT, UNIT, -1, 1]) { const q = g.parts.slice(); q[i] += d; if (q[i] < UNIT || q[i] > CAP) continue; const c = rgb(r.ids, q), e = gap(T, key(c)); if (e < g.dE - .02) { g = { ids: r.ids, parts: q, rgb: c, dE: e }; go = true; } } }
    tries.push(g); const low = g.dE, size = t => t.parts.reduce((a, b) => a + b, 0) + 3 * t.parts.filter(v => v % 1).length;
    return { ...tries.filter(t => t.dE <= low + .4).sort((a, b) => size(a) - size(b))[0], exact: x.dE };
  }
  // Rounded amounts can sit in a rut that single nudges cannot leave. For the few best mixes, also try changing two paints at
  // once, from the mix as found and from the same mix doubled or tripled (larger amounts allow finer proportions).
  function settle(r, T) {
    if (r.ids.length === 1) return r; const n = r.parts.length, at = q => { const c = rgb(r.ids, q); return { ids: r.ids, parts: q, rgb: c, dE: gap(T, key(c)), exact: r.exact }; }, tries = [r], top = Math.max(...r.parts);
    for (const k of [1, 2, 3]) { if (top * k > CAP) break; let g = k === 1 ? r : at(r.parts.map(v => v * k));
      for (let go = true; go;) { go = false; let best = g;
        for (let i = 0; i < n; i++) for (const d of [-1, -UNIT, UNIT, 1]) { const q = g.parts.slice(); q[i] += d; if (q[i] < UNIT || q[i] > CAP) continue; const x = at(q); if (x.dE < best.dE) best = x;
          for (let j = i + 1; j < n; j++) for (const e of [-1, -UNIT, UNIT, 1]) { const p = q.slice(); p[j] += e; if (p[j] < UNIT || p[j] > CAP) continue; const y = at(p); if (y.dE < best.dE) best = y; } }
        if (best.dE < g.dE - .02) { g = best; go = true; } }
      tries.push(g); }
    const low = Math.min(...tries.map(t => t.dE)), size = t => t.parts.reduce((a, b) => a + b, 0) + 3 * t.parts.filter(v => v % 1).length;
    return tries.filter(t => t.dE <= low + .4).sort((a, b) => size(a) - size(b))[0];
  }
  const byE = (a, b) => a.dE - b.dE;
  function search(target, own) {
    const T = key(target), one = own.map(i => ({ ids: [i], parts: [1], rgb: rgb([i], [1]) })).map(r => ({ ...r, dE: gap(T, key(r.rgb)) })).sort(byE), two = [], three = [], four = [];
    for (let i = 0; i < own.length; i++) for (let j = i + 1; j < own.length; j++) two.push(bestParts([own[i], own[j]], pairs, T));
    two.sort(byE);
    // Three paints: every combination for a normal box of paints; for a big one, grow only from the best pairs.
    const seen = new Set(), add = s => { s.sort((a, b) => a - b); const k = s.join(); if (!seen.has(k)) { seen.add(k); three.push(bestParts(s, triples, T)); } };
    if (own.length <= 16) for (let i = 0; i < own.length; i++) for (let j = i + 1; j < own.length; j++) for (let k = j + 1; k < own.length; k++) add([own[i], own[j], own[k]]);
    else for (const t of two.slice(0, 12)) for (const k of own) if (!t.ids.includes(k)) add([...t.ids, k]);
    three.sort(byE);
    // Four paints: every combination for a small palette such as Zorn's; otherwise grow from the best threes.
    const seen4 = new Set(), add4 = s => { s.sort((a, b) => a - b); const k = s.join(); if (!seen4.has(k)) { seen4.add(k); four.push(bestParts(s, quads, T)); } };
    if (own.length <= 6) { for (let i = 0; i < own.length; i++) for (let j = i + 1; j < own.length; j++) for (let k = j + 1; k < own.length; k++) for (let l = k + 1; l < own.length; l++) add4([own[i], own[j], own[k], own[l]]); }
    else for (const t of three.slice(0, own.length > 40 ? 2 : 5)) for (const k of own) if (!t.ids.includes(k)) add4([...t.ids, k]);
    four.sort(byE); for (const l of [two, three, four]) { for (let i = 0; i < Math.min(TOP, l.length); i++) l[i] = refine(l[i], T); l.sort(byE); for (let i = 0; i < Math.min(SETTLE, l.length); i++) l[i] = settle(l[i], T); l.sort(byE); }
    return { T, one, two, three, four };
  }
  // An extra paint must earn its place: it has to improve the match by COST.
  function recipes(target, own, want = 3) {
    if (!own.length) return [];
    const s = search(target, own), all = [...s.one, ...s.two.slice(0, 200), ...s.three.slice(0, 400), ...s.four.slice(0, 100)].map(r => ({ ...r, score: r.dE + COST * (r.ids.length - 1) })).sort((a, b) => a.score - b.score), out = [];
    const floor = all[0].dE;
    for (const r of all) { // alternatives must use a genuinely different set of paints, not the same set plus one
      if (out.length >= want) break; if (out.length && r.dE > floor + 6) continue;
      if (out.some(o => o.ids.every(i => r.ids.includes(i)) && o.dE - r.dE < COST || r.ids.every(i => o.ids.includes(i)))) continue; out.push(r);
    }
    // Always show the closest mix too, even when its extra paint did not earn a place above.
    const near = all.reduce((a, b) => b.dE < a.dE - .1 ? b : a), shown = Math.min(...out.map(r => r.dE)); if (shown - near.dE >= .5) { if (out.length >= want) out.pop(); out.push(near); }
    return out;
  }
  // Our K and S are estimates. DOUBT is how far a paint's real strength may be from ours, by how it was learned (log units; 0.7 is
  // about a factor of 2). Rough values from our own checks: mixer paints against the maker's weighed tints, the same paint read from
  // two photo sources, and same-named paints across brands. A paint stronger by a factor f acts exactly like f times as much of it,
  // so "what if its strength is off" is simply the same recipe with that paint's amount scaled.
  const DOUBT = O.doubt || { mixer: .25, cards: .3, brandcards: .4, maker: .3, tint: .45, unsure: .6, brand: .7, guess: .8 }, doubt = i => DOUBT[D.how ? D.how[i] : 'tint'] ?? .45;
  function z(i, j, seed) { let s = (i * 7919 + j * 104729 + seed * 1299721 + 12345) % 2147483647; const u = () => (s = s * 16807 % 2147483647) / 2147483647; u(); const a = u(), b = u(); return Math.sqrt(-2 * Math.log(a + 1e-12)) * Math.cos(2 * Math.PI * b); }
  // Expected difference of a recipe when every paint's strength is off by a random amount within its doubt, and the paint to watch:
  // the one whose error would hurt this recipe most.
  function risk(r, T, draws = 12, seed = 1) {
    let sum = 0; for (let j = 0; j < draws; j++) sum += gap(T, key(rgb(r.ids, r.parts.map((p, k) => p * Math.exp(doubt(r.ids[k]) * z(r.ids[k], j, seed))))));
    let watch = null, most = 0; const base = r.parts.indexOf(Math.max(...r.parts)); if (r.ids.length > 1) r.ids.forEach((i, k) => { if (k === base) return; /* the largest paint is the base; the others are added to it */ let e = 0; for (const sg of [-1, 1]) e += gap(T, key(rgb(r.ids, r.parts.map((p, q) => q === k ? p * Math.exp(sg * doubt(i)) : p)))) / 2; if (e - r.dE > most) { most = e - r.dE; watch = i; } });
    return { expected: sum / draws, watch, swing: most };
  }
  // The recipe that holds up best if our paint values are off: among mixes nearly as close as the closest, the lowest expected difference.
  function robust(target, own, slack = 4) {
    if (!own.length) return null; const s = search(target, own), all = [...s.one, ...s.two.slice(0, 200), ...s.three.slice(0, 400), ...s.four.slice(0, 100)].sort(byE), pool = all.filter(r => r.dE <= all[0].dE + slack).slice(0, 80).map(r => ({ ...r, ...risk(r, s.T) }));
    return { closest: pool[0], sturdy: pool.reduce((a, b) => b.expected < a.expected - .05 ? b : a), T: s.T };
  }
  // Which paint fixes "too dark", "too yellow" and so on: add a little of each and see which way the color moves.
  const FIX = [['too dark', 0, 1], ['too light', 0, -1], ['too yellow', 2, -1], ['too blue', 2, 1], ['too red', 1, -1], ['too green', 1, 1]];
  function fixes(r, own) {
    const base = lab(r.rgb), tot = r.parts.reduce((a, b) => a + b, 0), out = [], moves = own.map(i => { const c = lab(rgb([...r.ids, i], [...r.parts, tot * .08])); return { i, v: c.map((x, k) => x - base[k]) }; });
    for (const [say, ax, sg] of FIX) {
      let best = null; for (const m of moves) { const go = m.v[ax] * sg, len = Math.hypot(...m.v); if (go < .8 || go / len < .6) continue; const sc = go / len + (r.ids.includes(m.i) ? .25 : 0); if (!best || sc > best.sc) best = { sc, i: m.i }; }
      if (best) out.push({ say, i: best.i, inMix: r.ids.includes(best.i) });
    }
    return out;
  }
  // Why a color is out of reach. Hue names follow the Lab hue angle.
  const HUE = [[20, 'pink'], [50, 'red'], [75, 'orange'], [105, 'yellow'], [180, 'green'], [225, 'blue-green'], [290, 'blue'], [335, 'violet'], [361, 'pink']];
  function reach(target, r) {
    const T = lab(target), C = lab(r.rgb), hue = (Math.atan2(T[2], T[1]) * 180 / Math.PI + 360) % 360, ct = Math.hypot(T[1], T[2]), cr = Math.hypot(C[1], C[2]);
    return { hue: HUE.find(h => hue < h[0])[1], tooVivid: ct - cr > 8, gray: cr < 10 };
  }
  function wouldHelp(target, own, now, among) { // the one paint not owned that would improve the match most
    const T = key(target); let best = null;
    for (const x of among || Array.from({ length: n }, (_, i) => i)) { if (own.includes(x)) continue; const c = rgb([x], [1]), e = gap(T, key(c)); if (!best || e < best.dE) best = { ids: [x], parts: [1], rgb: c, dE: e, add: x };
      for (const o of own) { const r = bestParts([x, o], pairs, T); if (r.dE < best.dE) best = { ...r, add: x }; } }
    return best && now - best.dE >= 3 ? best : null;
  }
  return { rgb, lab, de, key, gap, risk, robust, doubt, recipes, fixes, reach, wouldHelp, solve, n };
}
if (typeof module !== 'undefined') module.exports = makeEngine;
