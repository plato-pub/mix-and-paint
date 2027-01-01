// Whole-picture palette, baseline with the search.
//   in:  a picture's main colours (with weights), the M tubes the painter owns, a limit of N tubes
//   out: which N tubes to use for the whole picture, and a recipe for every main colour
// The score of a set of tubes is the weighted colour difference of the main colours when each is mixed from that set only.
//   shortlist   the search, run once per main colour on all owned tubes, names each colour's ideal paints
//   greedy      add the tube that lowers the score most, until N tubes
//   swaps       replace a chosen tube with an unchosen one while that lowers the score
// Two ways to score a set while choosing: the search itself (slow, exact), or a small premix table of the set (fast).
// The final recipes always come from the search on the chosen tubes, so every variant is reported on the same footing.
//
// Usage: node picture_palette.cjs PICTURES.json OUT.json [SHARD OF]
//   Each picture is tried with five random palettes (a white plus random catalog paints) at 12, 20, 50 and 100 owned tubes,
//   and tube limits of 3, 4, 6 and 8. For 12 owned tubes and a limit of up to 6, every set of tubes is also tried (the exact best).
//   PICTURES.json: [{name, colors: [[r,g,b]...], weights: [...]}], made by `node picture_palette.cjs colours DIR OUT.json [range K]` from BMP images
//   (default: 10 colours by area; `range 15`: 15 colours that cover the picture's range of colours)
// --- shared with the phone page: start
const PP = (() => {
  const A = [[.4122214708, .5363325363, .0514459929], [.2119034982, .6806995451, .1073969566], [.0883024619, .2817188376, .6299787005]];
  const B = [[.2104542553, .793617785, -.0040720468], [1.9779984951, -2.428592205, .4505937099], [.0259040371, .7827717662, -.808675766]];
  const BI = [[1, .3963377774, .2158037573], [1, -.1055613458, -.0638541728], [1, -.0894841775, -1.291485548]];
  const AI = [[4.0767416621, -3.3077115913, .2309699292], [-1.2684380046, 2.6097574011, -.3413193965], [-.0041960863, -.7034186147, 1.707614701]];
  const dec = v => (v /= 255) > .04045 ? Math.pow((v + .055) / 1.055, 2.4) : v / 12.92;
  const enc = l => 255 * Math.min(1, Math.max(0, l > .0031308 ? 1.055 * Math.pow(l, 1 / 2.4) - .055 : 12.92 * l));
  function toOk(r, g, b) {
    const x = dec(r), y = dec(g), z = dec(b), c = A.map(m => Math.cbrt(m[0] * x + m[1] * y + m[2] * z));
    return B.map(m => m[0] * c[0] + m[1] * c[1] + m[2] * c[2]);
  }
  function fromOk(o) {
    const c = BI.map(m => (m[0] * o[0] + m[1] * o[1] + m[2] * o[2]) ** 3);
    return AI.map(m => enc(m[0] * c[0] + m[1] * c[1] + m[2] * c[2]));
  }
  // The picture's main colours: k-means on the pixels in OKLab. pixels: [r, g, b, r, g, b, ...] in 0-255.
  // chroma: how much a hue or chroma difference counts against a light-dark difference when grouping pixels. At 1, pixels are
  // grouped mostly by lightness and quiet hues (a grey-blue beside browns) merge; 3 keeps them apart.
  function mainColours(pixels, K = 10, rounds = 12, seed = 7, withLabels = false, chroma = 3) {
    const n = pixels.length / 3, ok = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const o = toOk(pixels[i * 3], pixels[i * 3 + 1], pixels[i * 3 + 2]); ok[i * 3] = o[0]; ok[i * 3 + 1] = o[1] * chroma; ok[i * 3 + 2] = o[2] * chroma; }
    let s = seed; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
    const cen = new Float64Array(K * 3), near = new Float64Array(n).fill(1e9), own = new Int32Array(n);
    let first = Math.floor(rnd() * n); cen.set(ok.subarray(first * 3, first * 3 + 3), 0);
    for (let k = 1; k <= K; k++) {             // k-means++ start: each new centre far from the ones chosen so far
      let total = 0;
      for (let i = 0; i < n; i++) { const a = ok[i * 3] - cen[(k - 1) * 3], b = ok[i * 3 + 1] - cen[(k - 1) * 3 + 1], c = ok[i * 3 + 2] - cen[(k - 1) * 3 + 2], d = a * a + b * b + c * c; if (d < near[i]) near[i] = d; total += near[i]; }
      if (k === K) break;
      let pick = rnd() * total, i = 0; while (i < n - 1 && (pick -= near[i]) > 0) i++;
      cen.set(ok.subarray(i * 3, i * 3 + 3), k * 3);
    }
    const sum = new Float64Array(K * 3), cnt = new Float64Array(K);
    for (let r = 0; r < rounds; r++) {
      sum.fill(0); cnt.fill(0);
      for (let i = 0; i < n; i++) {
        let best = 1e9, at = 0;
        for (let k = 0; k < K; k++) { const a = ok[i * 3] - cen[k * 3], b = ok[i * 3 + 1] - cen[k * 3 + 1], c = ok[i * 3 + 2] - cen[k * 3 + 2], d = a * a + b * b + c * c; if (d < best) { best = d; at = k; } }
        own[i] = at; cnt[at]++; sum[at * 3] += ok[i * 3]; sum[at * 3 + 1] += ok[i * 3 + 1]; sum[at * 3 + 2] += ok[i * 3 + 2];
      }
      for (let k = 0; k < K; k++) if (cnt[k]) { cen[k * 3] = sum[k * 3] / cnt[k]; cen[k * 3 + 1] = sum[k * 3 + 1] / cnt[k]; cen[k * 3 + 2] = sum[k * 3 + 2] / cnt[k]; }
    }
    const out = []; for (let k = 0; k < K; k++) if (cnt[k]) out.push({ k, rgb: fromOk([cen[k * 3], cen[k * 3 + 1] / chroma, cen[k * 3 + 2] / chroma]), weight: cnt[k] / n });
    out.sort((a, b) => b.weight - a.weight);
    if (withLabels) { const at = new Map(out.map((c, i) => [c.k, i])); return { colors: out.map(c => c.rgb), weights: out.map(c => c.weight), labels: Array.from(own, k => at.get(k)) }; }
    return { colors: out.map(c => c.rgb), weights: out.map(c => c.weight) };
  }
  // The picture's main colours chosen to cover its range of colours, not its area. A colour that fills half the picture and one
  // that appears in a few flowers each count once.
  //   1. Sort the pixels into small boxes of colour space; drop boxes with almost no pixels (noise).
  //   2. Start from the most common box; then keep adding the box that is farthest from every colour chosen so far.
  //   3. Settle each chosen colour on the middle of the boxes nearest to it (a box counts by the square root of its pixels), `settle`
  //      times. Settling pulls the lightest, darkest and strongest colours inward: a bright skin highlight ends up a step too dark
  //      and its pixels can jump to a nearby white. settle = 0 keeps the colours as chosen; subjectColours uses that.
  // weights: by default the square root of each colour's share of the picture, so a large area still counts more, but not in proportion.
  function spectrumColours(pixels, K = 10, withLabels = false, chroma = 2, power = .5, settle = 4) {
    const n = pixels.length / 3, ok = new Float32Array(n * 3), boxes = new Map(), key = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const o = toOk(pixels[i * 3], pixels[i * 3 + 1], pixels[i * 3 + 2]); ok[i * 3] = o[0]; ok[i * 3 + 1] = o[1] * chroma; ok[i * 3 + 2] = o[2] * chroma;
      const k = Math.round(ok[i * 3] / .04) * 1000000 + (Math.round(ok[i * 3 + 1] / .04) + 500) * 1000 + Math.round(ok[i * 3 + 2] / .04) + 500; key[i] = k;
      let b = boxes.get(k); if (!b) { b = { c: [0, 0, 0], n: 0 }; boxes.set(k, b); } b.c[0] += ok[i * 3]; b.c[1] += ok[i * 3 + 1]; b.c[2] += ok[i * 3 + 2]; b.n++;
    }
    const B = [...boxes.values()].filter(b => b.n >= Math.max(3, n * .0008)).map(b => ({ c: b.c.map(v => v / b.n), n: b.n, w: Math.sqrt(b.n) })); B.sort((a, b) => b.n - a.n);
    const d2 = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2, cen = [B[0].c.slice()], near = B.map(b => d2(b.c, cen[0]));
    while (cen.length < Math.min(K, B.length)) { let at = 0; for (let i = 1; i < B.length; i++) if (near[i] > near[at]) at = i; cen.push(B[at].c.slice()); for (let i = 0; i < B.length; i++) near[i] = Math.min(near[i], d2(B[i].c, B[at].c)); }
    for (let round = 0; round < settle; round++) {
      const sum = cen.map(() => [0, 0, 0, 0]);
      for (const b of B) { let best = 1e9, at = 0; for (let k = 0; k < cen.length; k++) { const d = d2(b.c, cen[k]); if (d < best) { best = d; at = k; } } const s2 = sum[at]; s2[0] += b.w * b.c[0]; s2[1] += b.w * b.c[1]; s2[2] += b.w * b.c[2]; s2[3] += b.w; }
      sum.forEach((s2, k) => { if (s2[3]) cen[k] = [s2[0] / s2[3], s2[1] / s2[3], s2[2] / s2[3]]; });
    }
    const cnt = new Float64Array(cen.length), labels = new Int32Array(n);
    for (let i = 0; i < n; i++) { let best = 1e9, at = 0; for (let k = 0; k < cen.length; k++) { const a = ok[i * 3] - cen[k][0], b = ok[i * 3 + 1] - cen[k][1], c = ok[i * 3 + 2] - cen[k][2], d = a * a + b * b + c * c; if (d < best) { best = d; at = k; } } labels[i] = at; cnt[at]++; }
    const order = [...cen.keys()].filter(k => cnt[k]).sort((a, b) => cnt[b] - cnt[a]), w = order.map(k => Math.pow(cnt[k] / n, power)), total = w.reduce((x, y) => x + y, 0), place = new Map(order.map((k, i) => [k, i]));
    const out = { colors: order.map(k => fromOk([cen[k][0], cen[k][1] / chroma, cen[k][2] / chroma])), weights: w.map(v => v / total), area: order.map(k => cnt[k] / n) };
    if (withLabels) out.labels = Array.from(labels, k => place.get(k));
    return out;
  }
  // Main colours with a primary subject. subject: for every pixel, 0..1, how much it belongs to the subject (for example a saliency map).
  // The subject gets its own share of the colour slots, and its colours count more (boost) when tubes are chosen.
  function subjectColours(pixels, subject, K = 15, share = .6, boost = 3, withLabels = false, cut = .35, chroma = 2) {
    const n = pixels.length / 3, inS = [], outS = []; for (let i = 0; i < n; i++) (subject[i] >= cut ? inS : outS).push(pixels[i * 3], pixels[i * 3 + 1], pixels[i * 3 + 2]);
    const ks = Math.max(1, Math.min(K - 1, Math.round(K * share))), a = spectrumColours(inS, ks, false, chroma, .5, 0), b = spectrumColours(outS, K - ks, false, chroma, .5, 0), cols = [...a.colors, ...b.colors];
    const okc = cols.map(c => { const o = toOk(c[0], c[1], c[2]); return [o[0], o[1] * chroma, o[2] * chroma]; }), cnt = new Float64Array(cols.length), sub = new Float64Array(cols.length), labels = new Int32Array(n);
    for (let i = 0; i < n; i++) { const o = toOk(pixels[i * 3], pixels[i * 3 + 1], pixels[i * 3 + 2]); let best = 1e9, at = 0; for (let k = 0; k < okc.length; k++) { const d = (o[0] - okc[k][0]) ** 2 + (o[1] * chroma - okc[k][1]) ** 2 + (o[2] * chroma - okc[k][2]) ** 2; if (d < best) { best = d; at = k; } } labels[i] = at; cnt[at]++; sub[at] += subject[i] >= cut ? 1 : 0; }
    const order = [...cols.keys()].filter(k => cnt[k]).sort((x, y) => cnt[y] - cnt[x]), w = order.map(k => Math.sqrt(cnt[k] / n) * (1 + (boost - 1) * sub[k] / cnt[k])), total = w.reduce((x, y) => x + y, 0), place = new Map(order.map((k, i) => [k, i]));
    const out = { colors: order.map(k => cols[k]), weights: w.map(v => v / total), area: order.map(k => cnt[k] / n), in_subject: order.map(k => sub[k] / cnt[k]) };
    if (withLabels) out.labels = Array.from(labels, k => place.get(k));
    return out;
  }
  // The best recipe the search finds for one colour from one set of tubes.
  function best(E, target, tubes) { let b = null; for (const r of E.recipes(target, tubes)) if (!b || r.dE < b.dE) b = r; return b; }
  // Score of a set of tubes, by the search: weighted colour difference over the main colours.
  function bySearch(E) { return (tubes, pic) => { let s = 0; for (let k = 0; k < pic.colors.length; k++) s += pic.weights[k] * best(E, pic.colors[k], tubes).dE; return s; }; }
  // Score of a set of tubes, by a premix table of that set (steps: 10 = 10% steps, 20 = 5% steps).
  function byTable(E, D, PM, steps) {
    return (tubes, pic) => {
      const T = PM.build(D, tubes, steps); let s = 0;
      for (let k = 0; k < pic.colors.length; k++) { const r = PM.recipe(T, PM.nearest(T, pic.colors[k])); s += pic.weights[k] * E.gap(E.key(pic.colors[k]), E.key(E.rgb(r.ids, r.parts))); }
      return s;
    };
  }
  // Choose N tubes from the candidates: greedy add, then swaps. Returns the tubes, their score and how many sets were scored.
  function choose(score, pic, candidates, N) {
    const seen = new Map(); let evals = 0;
    const val = set => { const key = set.slice().sort((a, b) => a - b).join(); if (!seen.has(key)) { seen.set(key, score(set, pic)); evals++; } return seen.get(key); };
    let chosen = [], now = Infinity; N = Math.min(N, candidates.length);
    while (chosen.length < N) {
      let bestV = Infinity, bestT = -1;
      for (const t of candidates) if (!chosen.includes(t)) { const v = val([...chosen, t]); if (v < bestV) { bestV = v; bestT = t; } }
      chosen.push(bestT); now = bestV;
    }
    for (let pass = 0; pass < 4; pass++) {
      let improved = false;
      for (let i = 0; i < chosen.length; i++) for (const t of candidates) if (!chosen.includes(t)) {
        const trial = chosen.slice(); trial[i] = t; const v = val(trial);
        if (v < now - 1e-6) { chosen = trial; now = v; improved = true; }
      }
      if (!improved) break;
    }
    return { tubes: chosen, score: now, evals };
  }
  // Every set of N tubes: the exact best, affordable only for a small palette.
  function exact(score, pic, tubes, N) {
    let bestV = Infinity, bestS = null, evals = 0; const cur = [];
    const go = start => { if (cur.length === N) { const v = score(cur, pic); evals++; if (v < bestV) { bestV = v; bestS = cur.slice(); } return; } for (let i = start; i <= tubes.length - (N - cur.length); i++) { cur.push(tubes[i]); go(i + 1); cur.pop(); } };
    go(0); return { tubes: bestS, score: bestV, evals };
  }
  // The paints the search would use for each main colour if every owned tube were allowed.
  function shortlist(E, pic, own) { const s = new Set(); let free = 0; for (let k = 0; k < pic.colors.length; k++) { const r = best(E, pic.colors[k], own); free += pic.weights[k] * r.dE; r.ids.forEach(i => s.add(i)); } return { tubes: [...s], unlimited: free }; }
  // The final answer for a chosen set: one search recipe per main colour, and the weighted difference.
  function finish(E, pic, tubes) { const recipes = pic.colors.map(c => best(E, c, tubes)); return { recipes, error: recipes.reduce((s, r, k) => s + pic.weights[k] * r.dE, 0) }; }
  // The three baselines. Each returns { tubes, error, ms, evals }.
  function searchScored(E, pic, own, N) {
    const t0 = Date.now(), sl = shortlist(E, pic, own), cand = sl.tubes.length >= N ? sl.tubes : own, c = choose(bySearch(E), pic, cand, N), f = finish(E, pic, c.tubes);
    return { tubes: c.tubes, error: f.error, recipes: f.recipes, evals: c.evals, shortlist: sl.tubes.length, unlimited: sl.unlimited, ms: Date.now() - t0 };
  }
  function tableScored(E, D, PM, pic, own, N, steps = 10) {
    const t0 = Date.now(), c = choose(byTable(E, D, PM, steps), pic, own, N), f = finish(E, pic, c.tubes);
    return { tubes: c.tubes, error: f.error, recipes: f.recipes, evals: c.evals, ms: Date.now() - t0 };
  }
  function exactBest(E, pic, own, N) { const t0 = Date.now(), c = exact(bySearch(E), pic, own, N); return { tubes: c.tubes, error: c.score, evals: c.evals, ms: Date.now() - t0 }; }
  // --- Hand-mix recipes (table steps) that keep the picture's light-dark order.
  // The C table recipes nearest to a target, each with its colour, its difference from the target and its lightness.
  function nearby(E, PM, T, target, C = 24, value = 1) {
    const t = E.key(target), a = t.k[0] / 150, b = t.k[1] / 150, c = t.k[2] / 150, col = T.col, rows = [], ds = [];
    for (let r = 0, p = 0; r < T.rows; r++, p += 3) { const x = value * (col[p] - a), y = col[p + 1] - b, z = col[p + 2] - c, d = x * x + y * y + z * z; if (rows.length < C || d < ds[ds.length - 1]) { let i = ds.length; while (i > 0 && ds[i - 1] > d) i--; ds.splice(i, 0, d); rows.splice(i, 0, r); if (ds.length > C) { ds.pop(); rows.pop(); } } }
    return rows.map(r => { const m = PM.recipe(T, r), rgb = E.rgb(m.ids, m.parts); return { ids: m.ids, parts: m.parts, rgb, dE: E.gap(t, E.key(rgb)), L: E.lab(rgb)[0] }; }).sort((x, y) => x.dE - y.dE);
  }
  // One recipe per main colour from the tubes' table. keep = false: each colour takes its own nearest recipe.
  // keep = true: the recipes are chosen together so that a colour lighter than another in the picture is not mixed darker than it
  // (colours sorted dark to light; the best chain of candidates by dynamic programming). gaps > 0 also charges, per lightness unit,
  // for changing the light-dark distance between neighbours in that order.
  // o.shun, o.fee: tubes to use only when they earn it; a recipe with one of them counts as o.fee further from its colour (with keep).
  // o.table: the tubes' table already built elsewhere (the app builds refinement's tables on the GPU), in PM.build's shape.
  function handMix(E, D, PM, pic, tubes, o = {}) {
    const T = o.table || PM.build(D, tubes, o.steps || 10), cand = pic.colors.map(c => nearby(E, PM, T, c, o.candidates || 24, o.value || 1)), K = cand.length;
    if (!o.keep) return cand.map(c => c[0]);
    const fee = r => o.shun && r.ids.some(i => o.shun.includes(i)) ? o.fee : 0;
    const L = pic.colors.map(c => E.lab(c)[0]), order = [...Array(K).keys()].sort((i, j) => L[i] - L[j]), cost = [], from = [];
    for (let s = 0; s < K; s++) {
      const k = order[s], prev = s ? order[s - 1] : -1; cost.push([]); from.push([]);
      for (let i = 0; i < cand[k].length; i++) {
        let bestV = s ? Infinity : 0, bestJ = -1;
        if (s) { const want = L[k] - L[prev], tol = want < 1 ? 1 : 0; for (let j = 0; j < cand[prev].length; j++) { const got = cand[k][i].L - cand[prev][j].L, v = cost[s - 1][j] + 100 * Math.max(0, -got - tol) + (o.gaps || 0) * (pic.weights[k] + pic.weights[prev]) / 2 * Math.abs(got - want); if (v < bestV) { bestV = v; bestJ = j; } } }
        cost[s].push(bestV + pic.weights[k] * (cand[k][i].dE + fee(cand[k][i]))); from[s].push(bestJ);
      }
    }
    const out = Array(K); let i = cost[K - 1].indexOf(Math.min(...cost[K - 1])); for (let s = K - 1; s >= 0; s--) { out[order[s]] = cand[order[s]][i]; i = from[s][i]; }
    return out;
  }
  // How a set of recipes does: weighted difference, lightness error, pairs whose light-dark order flipped (of the pairs at least
  // two lightness units apart in the picture), and the average change of the light-dark distance between two colours.
  function valueCheck(E1, pic, recipes) {
    const K = recipes.length, L = pic.colors.map(c => E1.lab(c)[0]), M = recipes.map(r => E1.lab(r.rgb)[0]); let diff = 0, light = 0, flips = 0, pairs = 0, gap = 0, gw = 0;
    for (let k = 0; k < K; k++) { diff += pic.weights[k] * E1.gap(E1.key(pic.colors[k]), E1.key(recipes[k].rgb)); light += pic.weights[k] * Math.abs(M[k] - L[k]); }
    for (let i = 0; i < K; i++) for (let j = i + 1; j < K; j++) { const want = L[i] - L[j], got = M[i] - M[j], w = pic.weights[i] * pic.weights[j]; gap += w * Math.abs(got - want); gw += w; if (Math.abs(want) >= 2) { pairs++; if (want * got < 0) flips++; } }
    return { difference: diff, lightness_error: light, flips, pairs, gap_error: gap / gw };
  }
  // --- The whole answer on the parts table: the recipe step the learned agent (picture_agent.py) is trained on.
  // A set's result: weighted difference with parts recipes and the value order kept, plus the charge for each tube.
  function partsScore(E, D, PM, pic, o) { const memo = new Map(); return tubes => { const key = tubes.slice().sort((a, b) => a - b).join(); if (!memo.has(key)) memo.set(key, tubes.length ? handMix(E, D, PM, pic, tubes, { steps: 'parts', keep: true, value: o.value }).reduce((s, r, k) => s + pic.weights[k] * r.dE, 0) + (o.charge || 0) * tubes.length : 1e9); return memo.get(key); }; }
  // Baseline: add the tube that helps most while it helps more than the charge, then swaps and take-outs while they help.
  function partsScored(E, D, PM, pic, own, N, o = {}) {
    const t0 = Date.now(), val = partsScore(E, D, PM, pic, o); let set = [], now = 1e9;
    while (set.length < N) { let bv = now, bt = -1; for (const t of own) if (!set.includes(t)) { const v = val([...set, t]); if (v < bv - 1e-6) { bv = v; bt = t; } } if (bt < 0) break; set.push(bt); now = bv; }
    for (let pass = 0; pass < 4; pass++) {
      let improved = false;
      for (let i = 0; i < set.length; i++) { for (const t of own) if (!set.includes(t)) { const trial = set.slice(); trial[i] = t; const v = val(trial); if (v < now - 1e-6) { set = trial; now = v; improved = true; } } if (set.length > 1) { const trial = set.filter((_, j) => j !== i), v = val(trial); if (v < now - 1e-6) { set = trial; now = v; improved = true; i--; } } }
      if (set.length < N) for (const t of own) if (!set.includes(t) && set.length < N) { const v = val([...set, t]); if (v < now - 1e-6) { set = [...set, t]; now = v; improved = true; } }
      if (!improved) break;
    }
    return { tubes: set, objective: now, ms: Date.now() - t0 };
  }
  // Every set of up to N tubes: the true best for this recipe step. Affordable for a dozen tubes.
  function partsExact(E, D, PM, pic, own, N, o = {}) {
    const t0 = Date.now(), val = partsScore(E, D, PM, pic, o); let bv = 1e9, bs = null; const cur = [];
    const go = start => { if (cur.length) { const v = val(cur); if (v < bv) { bv = v; bs = cur.slice(); } } if (cur.length === N) return; for (let i = start; i < own.length; i++) { cur.push(own[i]); go(i + 1); cur.pop(); } };
    go(0); return { tubes: bs, objective: bv, ms: Date.now() - t0 };
  }
  return { partsScore, partsScored, partsExact, nearby, handMix, valueCheck, mainColours, spectrumColours, subjectColours, best, bySearch, byTable, choose, exact, shortlist, finish, searchScored, tableScored, exactBest };
})();
// --- shared with the phone page: end
if (typeof module !== 'undefined' && require.main === module) {
  const HERE = require('path').dirname(process.argv[1]);   // the folder the script was started from: the paint data sits there, not beside this file
  const fs = require('fs');
  if (process.argv[2] === 'solve') {         // solve PICTURES.json OWN.json N VALUE OUT.json: tubes and recipes for each picture (search-scored)
    const D = JSON.parse(fs.readFileSync(HERE + '/model.json')), value = +process.argv[6] || 1, E = require('./engine.cjs')(D, { value }), E1 = require('./engine.cjs')(D), own = JSON.parse(fs.readFileSync(process.argv[4])), N = +process.argv[5];
    const out = JSON.parse(fs.readFileSync(process.argv[3])).map(pic => { const r = PP.searchScored(E, pic, own, N), plain = r.recipes.map((x, k) => E1.gap(E1.key(pic.colors[k]), E1.key(x.rgb))); return { picture: pic.name, N, value, tubes: r.tubes.map(i => ({ id: i, name: D.names[i], brand: D.brand[i] })), score: r.error, difference: plain.reduce((s, v, k) => s + pic.weights[k] * v, 0), lightness_error: r.recipes.reduce((s, x, k) => s + pic.weights[k] * Math.abs(E1.lab(x.rgb)[0] - E1.lab(pic.colors[k])[0]), 0), ms: r.ms, recipes: r.recipes.map((x, k) => ({ target: pic.colors[k], weight: pic.weights[k], rgb: x.rgb, difference: plain[k], paints: x.ids.map((i, j) => ({ name: D.names[i], parts: x.parts[j] })) })) }; });
    fs.writeFileSync(process.argv[7], JSON.stringify(out)); console.log(out.map(o => `${o.picture} N=${N} value=${value}: difference ${o.difference.toFixed(2)}, lightness error ${o.lightness_error.toFixed(2)}, ${o.ms} ms`).join('\n')); process.exit(0);
  }
  if (process.argv[2] === 'colours') {       // BMP images (24 or 32 bit, uncompressed) -> main colours
    const dir = process.argv[3], out = [];
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.bmp')).sort()) {
      const b = fs.readFileSync(dir + '/' + f), off = b.readUInt32LE(10), w = b.readInt32LE(18), h = Math.abs(b.readInt32LE(22)), bpp = b.readUInt16LE(28) / 8, row = Math.ceil(w * bpp / 4) * 4, px = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = off + y * row + x * bpp; px.push(b[p + 2], b[p + 1], b[p]); }
      out.push({ name: f.replace('.bmp', ''), pixels: w * h, ...(process.argv[5] === 'range' ? PP.spectrumColours(px, +process.argv[6] || 15) : PP.mainColours(px, 10)) });
    }
    fs.writeFileSync(process.argv[4], JSON.stringify(out)); console.log(out.length, 'pictures'); process.exit(0);
  }
  // VALUE (environment): how much more lightness counts than in the standard measure (1 / kL). NOEXACT=1 skips the every-set check.
  const D = JSON.parse(fs.readFileSync(HERE + '/model.json')), VALUE = +process.env.VALUE || 1, engines = {}, engine = v => engines[v] || (engines[v] = require('./engine.cjs')(D, { value: v })), E = engine(VALUE), E1 = engine(1);
  // A chosen set judged with search recipes: the score at this value weight, the standard difference, and the lightness error.
  const judge = (Ev, pic, tubes) => { const f = PP.finish(Ev, pic, tubes); let plain = 0, light = 0; f.recipes.forEach((x, k) => { plain += pic.weights[k] * E1.gap(E1.key(pic.colors[k]), E1.key(x.rgb)); light += pic.weights[k] * Math.abs(E1.lab(x.rgb)[0] - E1.lab(pic.colors[k])[0]); }); return { tubes, error: f.error, difference: plain, lightness_error: light }; };
  eval(fs.readFileSync(__dirname + '/premix_table.cjs', 'utf8').split('// --- shared with the phone page: end')[0] + ';globalThis.PM=PM');
  const pics = ['cases', 'finish', 'handmix', 'partsjudge', 'parts'].includes(process.argv[2]) ? [] : JSON.parse(fs.readFileSync(process.argv[2])), shard = +process.argv[4] || 0, of = +process.argv[5] || 1, res = [];
  let s = 99; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296, every = [...Array(D.K.length).keys()], brands = Object.keys(D.sets);
  const palette = M => { const white = D.sets[brands[Math.floor(rnd() * brands.length)]].starter[0], pool = every.slice(), own = [white]; while (own.length < M) { const t = pool.splice(Math.floor(rnd() * pool.length), 1)[0]; if (!own.includes(t)) own.push(t); } return own; };
  if (process.argv[2] === 'handmix') {       // handmix IN.json OUT.json [GAPS]: for every set of tubes in IN (as for `finish`), 10% hand-mix recipes three ways
    const C = JSON.parse(fs.readFileSync(process.argv[3])), gaps = +process.argv[5] || 1;
    for (const c of C) for (const k of Object.keys(c)) if (c[k] && c[k].tubes) { const Ev = engine(c[k].value || 1), o = { value: c[k].value || 1 }; c[k].hand = { each: PP.valueCheck(E1, c, PP.handMix(Ev, D, PM, c, c[k].tubes, o)), ordered: PP.valueCheck(E1, c, PP.handMix(Ev, D, PM, c, c[k].tubes, { ...o, keep: true })), gaps: PP.valueCheck(E1, c, PP.handMix(Ev, D, PM, c, c[k].tubes, { ...o, keep: true, gaps })) }; }
    fs.writeFileSync(process.argv[4], JSON.stringify(C)); console.log(C.length, 'cases'); process.exit(0);
  }
  let job = 0; const REPS = 5;   // random palettes per picture and palette size
  // How a chosen set does on the parts table with the value order kept: the objective (with the charge) and the plain measures.
  const CHARGE = +process.env.CHARGE || 0, partsJudge = (pic, tubes, value, charge) => { const Ev = engine(value), rs = PP.handMix(Ev, D, PM, pic, tubes, { steps: 'parts', keep: true, value }), used = new Set(rs.flatMap(r => r.ids)); return { ...PP.valueCheck(E1, pic, rs), objective: rs.reduce((s, r, k) => s + pic.weights[k] * r.dE, 0) + charge * tubes.length, tubes, used: used.size }; };
  if (process.argv[2] === 'partsjudge') {    // partsjudge IN.json OUT.json: IN as for `finish`; each entry's tubes judged with the parts recipe step (its own value and charge)
    const C = JSON.parse(fs.readFileSync(process.argv[3])); for (const c of C) for (const k of Object.keys(c)) if (c[k] && c[k].tubes) Object.assign(c[k], partsJudge(c, c[k].tubes, c[k].value || 1, c[k].charge || 0));
    fs.writeFileSync(process.argv[4], JSON.stringify(C)); console.log(C.length, 'cases judged'); process.exit(0);
  }
  if (process.argv[2] === 'parts') {         // parts PICTURES.json OUT.json [SHARD OF]: the baselines on the parts table (VALUE and CHARGE from the environment)
    const P2 = JSON.parse(fs.readFileSync(process.argv[3])), sh = +process.argv[5] || 0, n = +process.argv[6] || 1, out = [];
    for (const M of [12, 20, 50, 100]) for (let p = 0; p < P2.length; p++) for (let rep = 0; rep < REPS; rep++) { const own = palette(M); for (const N of [3, 4, 6, 8]) { if (job++ % n !== sh) continue; const pic = P2[p], r = { picture: pic.name, palette: rep, M, N, value: VALUE, charge: CHARGE }, o = { value: VALUE, charge: CHARGE };
      const a = PP.partsScored(E, D, PM, pic, own, N, o); r.table = { ...partsJudge(pic, a.tubes, VALUE, CHARGE), ms: a.ms }; if (M === 12) { const x = PP.partsExact(E, D, PM, pic, own, N, o); r.exact = { ...partsJudge(pic, x.tubes, VALUE, CHARGE), ms: x.ms }; }
      out.push(r); console.log(JSON.stringify(r)); fs.writeFileSync(process.argv[4], JSON.stringify(out)); } }
    process.exit(0);
  }
  if (process.argv[2] === 'cases' || process.argv[2] === 'finish') {
    // cases PICTURES.json OUT.json: the benchmark cases as data, for another method to solve.
    // finish IN.json OUT.json: IN holds cases with tubes picked by other methods ({name: {tubes}}); adds each one's error with search recipes.
    if (process.argv[2] === 'cases') { const P2 = JSON.parse(fs.readFileSync(process.argv[3])), out = []; for (const M of [12, 20, 50, 100]) for (let p = 0; p < P2.length; p++) for (let rep = 0; rep < REPS; rep++) { const own = palette(M); for (const N of [3, 4, 6, 8]) out.push({ picture: P2[p].name, palette: rep, M, N, colors: P2[p].colors, weights: P2[p].weights, own }); } fs.writeFileSync(process.argv[4], JSON.stringify(out)); console.log(out.length, 'cases'); }
    else { const C = JSON.parse(fs.readFileSync(process.argv[3])); for (const c of C) for (const k of Object.keys(c)) if (c[k] && c[k].tubes) Object.assign(c[k], judge(engine(c[k].value || 1), c, c[k].tubes)); fs.writeFileSync(process.argv[4], JSON.stringify(C)); console.log(C.length, 'cases finished'); }
    process.exit(0);
  }
  for (const M of [12, 20, 50, 100]) for (let p = 0; p < pics.length; p++) for (let rep = 0; rep < REPS; rep++) {
    const own = palette(M);                   // the same palettes in every shard: the random stream does not depend on the shard
    for (const N of [3, 4, 6, 8]) {
      if (job++ % of !== shard) continue;
      const pic = pics[p], r = { picture: pic.name, palette: rep, M, N, value: VALUE };
      const a = PP.searchScored(E, pic, own, N), t10 = PP.tableScored(E, D, PM, pic, own, N, 10), t5 = N <= 6 ? PP.tableScored(E, D, PM, pic, own, N, 20) : null;
      r.unlimited = a.unlimited; r.search = { ...judge(E, pic, a.tubes), ms: a.ms, evals: a.evals, shortlist: a.shortlist }; r.table10 = { ...judge(E, pic, t10.tubes), ms: t10.ms, evals: t10.evals }; if (t5) r.table5 = { ...judge(E, pic, t5.tubes), ms: t5.ms, evals: t5.evals };
      if (M === 12 && N <= 6 && !process.env.NOEXACT) { const x = PP.exactBest(E, pic, own, N); r.exact = { ...judge(E, pic, x.tubes), ms: x.ms, evals: x.evals }; }
      res.push(r); console.log(JSON.stringify(r)); fs.writeFileSync(process.argv[3], JSON.stringify(res));
    }
  }
}
