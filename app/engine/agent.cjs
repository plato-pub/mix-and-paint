// The palette model (picture_agent.py, without the preview input) in plain JavaScript, for the browser. Two kinds, told apart by the weights' options:
//   Editor   adds a tube, takes one out, or stops; at most N + 8 turns
//   Swapper  adds a tube, replaces a chosen tube by another in one move, or stops; at most N + 4 turns
// Same tokens, same network, same game as the Python; test_agent.cjs checks its picks against the Python's.
//   const A = makeAgent(W, E, D, PM, PP)       W: the JSON of export_weights.py
//   A.play(pic, own, N, o)      -> { tubes, turns, moves }       one top-choice rollout
//   A.polish(pic, own, N, tubes, o) -> { tubes, objective, passes, judged }   swaps only, judged by the full recipe step
//   A.playWith(net, ...), A.polishWith(net, ...)                 the same two with another network: net(call) -> Promise of { y, replace }
//                               o.screen(trials) -> Promise of positions: polish then judges only those trial sets (A.local is the JavaScript network as a `net`)
//   A.shortlist(pic, own, most) -> tubes                         a cheap cut of a very large set of tubes
//   A.objective(pic, tubes, charge)                              weighted difference with the recipe step + charge x tubes
// pic: { colors: [[r, g, b] 0-255], weights }. own: paint numbers in D. o: { charge = .1 }.
function makeAgent(W, E, D, PM, PP) {
  const cfg = W.cfg, width = cfg.width, H = 4, dh = width / H, P = {};
  if (cfg.preview || cfg.mlp) throw new Error('agent.cjs runs the models without the preview input (Editor, Swapper)');
  for (const k in W.data) { const b = typeof atob === 'function' ? Uint8Array.from(atob(W.data[k]), c => c.charCodeAt(0)) : new Uint8Array(Buffer.from(W.data[k], 'base64')); P[k] = new Float32Array(b.buffer, b.byteOffset, b.length / 4); }
  const DOUBT = { mixer: .25, cards: .3, brandcards: .4, maker: .3, tint: .45, unsure: .6, brand: .7, guess: .8 }, SWAP = !!cfg.swap, EXTRA = SWAP ? 4 : 8, SHORT = 8, VALUE = 1, KL = 1;
  // y (T, out) = x (T, inn) W^T + b
  function linear(x, T, inn, w, b, out, y, at = 0) { for (let t = 0; t < T; t++) { const xo = t * inn, yo = at + t * out; for (let o = 0; o < out; o++) { let s0 = b[o], s1 = 0, s2 = 0, s3 = 0, i = 0; const wo = o * inn, n4 = inn - 3; for (; i < n4; i += 4) { s0 += w[wo + i] * x[xo + i]; s1 += w[wo + i + 1] * x[xo + i + 1]; s2 += w[wo + i + 2] * x[xo + i + 2]; s3 += w[wo + i + 3] * x[xo + i + 3]; } for (; i < inn; i++) s0 += w[wo + i] * x[xo + i]; y[yo + o] = s0 + s1 + s2 + s3; } } return y; }
  function norm(x, T, w, b, y) { for (let t = 0; t < T; t++) { const o = t * width; let m = 0, v = 0; for (let i = 0; i < width; i++) m += x[o + i]; m /= width; for (let i = 0; i < width; i++) { const d = x[o + i] - m; v += d * d; } const s = 1 / Math.sqrt(v / width + 1e-5); for (let i = 0; i < width; i++) y[o + i] = (x[o + i] - m) * s * w[i] + b[i]; } return y; }
  const erf = x => { const s = x < 0 ? -1 : 1, a = Math.abs(x), t = 1 / (1 + .3275911 * a); return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-a * a)); };
  // Scores for adding each tube (M), taking each out (M) and stopping (1). tx (M, 36), cx (K, 13). The tubes' final states stay in `hidden` for replaces().
  let hidden = null;
  function forward(tx, cx, M, K) {
    const T = M + K, h = new Float32Array(T * width), n = new Float32Array(T * width), qkv = new Float32Array(T * 3 * width), att = new Float32Array(T * width), tmp = new Float32Array(T * width), ff = new Float32Array(T * 4 * width), a = new Float32Array(T), sc = 1 / Math.sqrt(dh);
    linear(tx, M, 36, P['tube.weight'], P['tube.bias'], width, h); linear(cx, K, 13, P['col.weight'], P['col.bias'], width, h, M * width);
    for (let l = 0; l < cfg.layers; l++) {
      const p = 'body.layers.' + l + '.'; norm(h, T, P[p + 'norm1.weight'], P[p + 'norm1.bias'], n); linear(n, T, width, P[p + 'self_attn.in_proj_weight'], P[p + 'self_attn.in_proj_bias'], 3 * width, qkv); att.fill(0);
      for (let hd = 0; hd < H; hd++) { const qo = hd * dh, ko = width + hd * dh, vo = 2 * width + hd * dh;
        for (let i = 0; i < T; i++) { let top = -1e30; const qi = i * 3 * width + qo;
          for (let j = 0; j < T; j++) { let s = 0; const kj = j * 3 * width + ko; for (let d = 0; d < dh; d++) s += qkv[qi + d] * qkv[kj + d]; s *= sc; a[j] = s; if (s > top) top = s; }
          let z = 0; for (let j = 0; j < T; j++) { a[j] = Math.exp(a[j] - top); z += a[j]; }
          const oi = i * width + qo; for (let j = 0; j < T; j++) { const w = a[j] / z; if (w < 1e-7) continue; const vj = j * 3 * width + vo; for (let d = 0; d < dh; d++) att[oi + d] += w * qkv[vj + d]; } } }
      linear(att, T, width, P[p + 'self_attn.out_proj.weight'], P[p + 'self_attn.out_proj.bias'], width, tmp); for (let i = 0; i < h.length; i++) h[i] += tmp[i];
      norm(h, T, P[p + 'norm2.weight'], P[p + 'norm2.bias'], n); linear(n, T, width, P[p + 'linear1.weight'], P[p + 'linear1.bias'], 4 * width, ff); for (let i = 0; i < ff.length; i++) ff[i] = .5 * ff[i] * (1 + erf(ff[i] * Math.SQRT1_2));
      linear(ff, T, 4 * width, P[p + 'linear2.weight'], P[p + 'linear2.bias'], width, tmp); for (let i = 0; i < h.length; i++) h[i] += tmp[i];
    }
    const y = new Float32Array(2 * M + 1), o2 = new Float32Array(M * 2), mean = new Float32Array(width), one = new Float32Array(1);
    norm(h, M, P['out.0.weight'], P['out.0.bias'], n); linear(n, M, width, P['out.1.weight'], P['out.1.bias'], 2, o2); for (let m = 0; m < M; m++) { y[m] = o2[m * 2]; y[M + m] = o2[m * 2 + 1]; }
    for (let t = 0; t < T; t++) for (let i = 0; i < width; i++) mean[i] += h[t * width + i] / T;
    norm(mean, 1, P['stop.0.weight'], P['stop.0.bias'], tmp); linear(tmp, 1, width, P['stop.1.weight'], P['stop.1.bias'], 1, one); y[2 * M] = one[0]; hidden = h; return y;
  }
  // Swapper, after forward(): the best replace (chosen tube i out, tube j in) = take-out score of i + add score of j + a term for the pair.
  function replaces(y, M, picked, last) {
    const outs = [], si = new Float32Array(M * 64); for (let m = 0; m < M; m++) if (picked[m]) outs.push(m); if (!outs.length) return null;
    linear(hidden, M, width, P['si.weight'], P['si.bias'], 64, si); const rows = new Float32Array(outs.length * width), so = new Float32Array(outs.length * 64); outs.forEach((m, r) => rows.set(hidden.subarray(m * width, (m + 1) * width), r * width));
    linear(rows, outs.length, width, P['so.weight'], P['so.bias'], 64, so); let best = -1e30, move = null;
    for (let r = 0; r < outs.length; r++) for (let j = 0; j < M; j++) { if (picked[j] || j === last) continue; let d = 0; for (let k = 0; k < 64; k++) d += so[r * 64 + k] * si[j * 64 + k]; const v = y[M + outs[r]] + y[j] + d / 8; if (v > best) { best = v; move = { out: outs[r], into: j, score: v }; } }
    return move;
  }
  // Per tube: what the model is told about it, apart from the game state.
  const fixed = new Map(), tubeFacts = t => { if (!fixed.has(t)) { const f = new Float32Array(28), lab = E.lab(E.rgb([t], [1])); for (let b = 0; b < 12; b++) { f[b] = Math.log(D.K[t][b]) / 3; f[12 + b] = Math.log(D.S[t][b]) / 3; } f[24] = lab[0] / 100; f[25] = lab[1] / 100; f[26] = lab[2] / 100; f[27] = DOUBT[D.how[t]] === undefined ? .45 : DOUBT[D.how[t]]; fixed.set(t, f); } return fixed.get(t); };
  // The tubes chosen so far, seen through three-tube parts recipes: per main colour the difference and the lightness error.
  function quick(pic, set) { const T = PM.build(D, set, 'parts', 3); return pic.colors.map(c => { const r = PP.nearby(E, PM, T, c, 1, VALUE)[0]; return [r.dE, r.L - E.lab(c)[0]]; }); }
  function tokens(pic, own, N, picked, last, t, charge) {
    const M = own.length, K = pic.colors.length, set = own.filter((_, i) => picked[i]), size = set.length, has = size > 0 ? 1 : 0, q = has ? quick(pic, set) : null, tx = new Float32Array(M * 36), cx = new Float32Array(K * 13), st = [N / 8, t / 8, M / 100, (KL - .75) / .25, charge / .25, size / 8];
    for (let m = 0; m < M; m++) { const o = m * 36; tx.set(tubeFacts(own[m]), o); tx[o + 28] = picked[m] ? 1 : 0; for (let i = 0; i < 6; i++) tx[o + 29 + i] = st[i]; tx[o + 35] = m === last ? 1 : 0; }
    for (let k = 0; k < K; k++) { const o = k * 13, lab = E.lab(pic.colors[k]); cx[o] = lab[0] / 100; cx[o + 1] = lab[1] / 100; cx[o + 2] = lab[2] / 100; cx[o + 3] = pic.weights[k] * 5; cx[o + 4] = has ? q[k][0] / 10 : 0; cx[o + 5] = has ? q[k][1] / 20 : 0; cx[o + 6] = has; for (let i = 0; i < 6; i++) cx[o + 7 + i] = st[i]; }
    return { tx, cx, M, K };
  }
  // The game and the polish are written once, as steps that hand out each network call ({ x: tokens, picked: chosen slots }) and take back
  // its scores ({ y, replace(picked, last) }). run() answers the calls with the JavaScript network; runWith() awaits another one (Core ML on the phone).
  const local = q => { const y = forward(q.x.tx, q.x.cx, q.x.M, q.x.K), M = q.x.M; return { y, replace: (picked, last) => replaces(y, M, picked, last) }; };
  // A step may also ask { screen: trial sets }: which of these are worth judging exactly? (A GPU can rank them cheaply; see the app.) No answer means all.
  // After a ranking it may ask { tables: positions } for those trials' recipe tables, built where the ranking was made (PM.build's colours); no answer means build them here.
  const run = g => { let r = g.next(); while (!r.done) r = g.next(r.value.screen || r.value.tables ? null : local(r.value)); return r.value; }, runWith = async (g, net, screen, tables) => { let r = g.next(); while (!r.done) r = g.next(r.value.screen ? (screen ? await screen(r.value.screen) : null) : r.value.tables ? (tables ? await tables(r.value.tables) : null) : await net(r.value)); return r.value; };
  const slots = picked => { const o = []; for (let m = 0; m < picked.length; m++) if (picked[m]) o.push(m); return o; };
  // One rollout, always the top-scored legal move: add a tube, take one out (Editor) or replace one (Swapper), or stop. Never more than N tubes.
  function* playSteps(pic, own, N, o = {}) {
    const M = own.length, picked = new Uint8Array(M), charge = o.charge === undefined ? .1 : o.charge, moves = []; let last = -1, size = 0;
    for (let t = 0; t < N + EXTRA; t++) {
      const s = yield { x: tokens(pic, own, N, picked, last, t, charge), picked: SWAP ? slots(picked) : [] }, y = s.y; let best = -1e30, a = -1;
      for (let m = 0; m < M; m++) { if (!picked[m] && size < N && m !== last && y[m] > best) { best = y[m]; a = m; } if (!SWAP && picked[m] && size >= 2 && y[M + m] > best) { best = y[M + m]; a = M + m; } }
      const rp = SWAP ? s.replace(picked, last) : null; if (rp && rp.score > best) { best = rp.score; a = -2; }
      if (size >= 1 && y[2 * M] > best) a = 2 * M;
      if (a === 2 * M || a === -1) { moves.push('stop'); break; }
      if (a === -2) { picked[rp.out] = 0; picked[rp.into] = 1; last = rp.out; moves.push('replace'); }
      else if (a < M) { picked[a] = 1; size++; last = -1; moves.push('add'); } else { picked[a - M] = 0; size--; last = a - M; moves.push('out'); }
    }
    return { tubes: own.filter((_, i) => picked[i]), turns: moves.length, moves };
  }
  const objective = (pic, tubes, charge = .1, table) => tubes.length ? PP.handMix(E, D, PM, pic, tubes, { steps: 'parts', keep: true, value: VALUE, table }).reduce((s, r, k) => s + pic.weights[k] * r.dE, 0) + charge * tubes.length : 1e9;
  // Table polish: swap one chosen tube for one of the 8 unchosen tubes the model scores highest for adding, while the full recipe step says it helps.
  function* polishSteps(pic, own, N, tubes, o = {}) {
    const charge = o.charge === undefined ? .1 : o.charge, M = own.length; let set = tubes.slice(), cur = objective(pic, set, charge), passes = 0, judged = 1;
    for (let pass = 0; pass < 4 && M > set.length; pass++) {
      const picked = Uint8Array.from(own, t => set.includes(t) ? 1 : 0), y = (yield { x: tokens(pic, own, N, picked, -1, N, charge), picked: [] }).y, cand = [...Array(M).keys()].filter(m => !picked[m]).sort((a, b) => y[b] - y[a]).slice(0, SHORT); let best = cur - 1e-4, swap = null; passes++;
      const trials = []; for (let i = 0; i < set.length; i++) for (const m of cand) { const trial = set.slice(); trial[i] = own[m]; trials.push(trial); }
      // With a ranking of the trials (most promising first), judge them a dozen at a time and stop at the first dozen that holds an
      // improvement; with none, judge them all. Either way a pass ends without a swap only when no trial improves.
      const ranked = o.screen && (yield { screen: trials }), order = ranked || [...trials.keys()], group = ranked ? 12 : trials.length;
      for (let at = 0; at < order.length && !swap; at += group) { const some = order.slice(at, at + group), cols = ranked && o.tables ? yield { tables: some } : null, L = cols && PM.layout(set.length, 'parts', 4);
        some.forEach((j, n) => { const v = objective(pic, trials[j], charge, cols && cols[n] ? { own: trials[j], steps: 'parts', rows: L.rows, idx: L.idx, w: L.w, col: cols[n] } : undefined); judged++; if (v < best) { best = v; swap = trials[j]; } }); }
      if (!swap) break; set = swap; cur = best;
    }
    return { tubes: set, objective: cur, passes, judged };
  }
  const play = (pic, own, N, o) => run(playSteps(pic, own, N, o)), polish = (pic, own, N, tubes, o) => run(polishSteps(pic, own, N, tubes, o));
  const playWith = (net, pic, own, N, o) => runWith(playSteps(pic, own, N, o), net), polishWith = (net, pic, own, N, tubes, o) => runWith(polishSteps(pic, own, N, tubes, o), net, o && o.screen, o && o.tables);
  // A cheap cut of a very large set: tubes that come close to a main colour alone, or mixed in two-tube parts recipes with one of a few anchor tubes
  // (the tubes that did best alone, and a white); near-twins (same colour, same pigment behaviour) are dropped, the better-known paint kept.
  function shortlist(pic, own, most = 150) {
    const K = pic.colors.length, keys = pic.colors.map(c => E.key(c)), PARTS = [1, 2, 4, 8, 16], pairs = []; for (const x of PARTS) for (const y of PARTS) pairs.push([x, y]);
    const lab = own.map(t => E.lab(E.rgb([t], [1]))), doubt = t => DOUBT[D.how[t]] === undefined ? .45 : DOUBT[D.how[t]], keep = [];
    own.map((t, i) => i).sort((a, b) => doubt(own[a]) - doubt(own[b])).forEach(i => { if (!keep.some(j => Math.hypot(lab[i][0] - lab[j][0], lab[i][1] - lab[j][1], lab[i][2] - lab[j][2]) < 1.5 && twin(own[i], own[j]))) keep.push(i); });
    function twin(a, b) { let d = 0; for (let k = 0; k < 12; k++) d = Math.max(d, Math.abs(Math.log(D.K[a][k] / D.S[a][k]) - Math.log(D.K[b][k] / D.S[b][k])), Math.abs(Math.log(D.S[a][k] / D.S[b][k]))); return d < .35; }
    const pool = keep.map(i => own[i]), alone = pool.map(t => { const k = E.key(E.rgb([t], [1])); return keys.map(c => E.gap(c, k)); }), score = (d, k) => pic.weights[k] * Math.max(0, 40 - d);
    const total = alone.map(a => a.reduce((s, d, k) => s + score(d, k), 0)), whites = pool.map((t, i) => i).filter(i => lab[keep[i]][0] > 93).sort((a, b) => doubt(pool[a]) - doubt(pool[b])).slice(0, 2), darks = pool.map((t, i) => i).sort((a, b) => lab[keep[a]][0] - lab[keep[b]][0]).slice(0, 2);
    const anchors = [...new Set([...whites, ...darks, ...pool.map((t, i) => i).sort((a, b) => total[b] - total[a]).slice(0, 4)])], best = pool.map((t, i) => alone[i].slice());
    for (let i = 0; i < pool.length; i++) for (const a of anchors) if (a !== i) for (const [x, y] of pairs) { const k = E.key(E.rgb([pool[i], pool[a]], [x, y])); for (let c = 0; c < K; c++) { const d = E.gap(keys[c], k); if (d < best[i][c]) best[i][c] = d; } }
    const chosen = new Set(anchors), per = Math.max(3, Math.floor(most / K)), rank = c => pool.map((t, i) => i).sort((a, b) => best[a][c] - best[b][c]);
    const ranks = keys.map((_, c) => rank(c)); for (let r = 0; r < pool.length && chosen.size < most; r++) for (let c = 0; c < K && chosen.size < most; c++) if (r < per * 3) chosen.add(ranks[c][r]);
    return [...chosen].map(i => pool[i]);
  }
  return { forward, tokens, play, polish, playWith, polishWith, local, shortlist, objective, quick, swap: SWAP, name: SWAP ? 'Swapper' : 'Editor' };
}
if (typeof module !== 'undefined') module.exports = makeAgent;
