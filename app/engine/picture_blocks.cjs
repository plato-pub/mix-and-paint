// Main colours from blocks: the picture is first cut into blocks of similar colour and value that hang together in space, and
// the main colours are then chosen from the blocks, with the focus segment counting more.
//   1. Superpixels (SLIC): a grid of small patches, each grown to follow edges.
//   2. Neighbouring patches of nearly the same colour and value join into blocks; specks join their most similar neighbour.
//   3. Blocks of similar colour anywhere in the picture are merged until K colours are left. A block counts by the square root
//      of its area, times `boost` inside the focus segment, so a small area keeps its colour more easily and the subject more still.
//   Every main colour is the true average of its pixels, so no colour is pulled lighter or darker than what it stands for.
function blockColours(pixels, w, h, subject, K = 15, o = {}) {
  const n = w * h, chroma = o.chroma || 2, value = o.value || 1, nsp = o.patches || 400, m = o.compact || .06, join = o.join || .035, speck = o.speck || Math.max(8, Math.round(n * .0003)), boost = o.boost || 3, cut = .35;
  const f = v => { v /= 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }, P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const r = f(pixels[i * 3]), g = f(pixels[i * 3 + 1]), b = f(pixels[i * 3 + 2]), l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), mm = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    P[i * 3] = value * (.2104542553 * l + .793617785 * mm - .0040720468 * s); P[i * 3 + 1] = chroma * (1.9779984951 * l - 2.428592205 * mm + .4505937099 * s); P[i * 3 + 2] = chroma * (.0259040371 * l + .7827717662 * mm - .808675766 * s); }
  // 1. superpixels
  const S = Math.max(2, Math.sqrt(n / nsp)), gx = Math.max(1, Math.round(w / S)), gy = Math.max(1, Math.round(h / S)), C = gx * gy, cen = new Float32Array(C * 5), lab = new Int32Array(n), dist = new Float32Array(n), k2 = (m / S) * (m / S);
  for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) { const x = Math.min(w - 1, Math.floor((i + .5) * w / gx)), y = Math.min(h - 1, Math.floor((j + .5) * h / gy)), p = y * w + x, c = (j * gx + i) * 5; cen[c] = P[p * 3]; cen[c + 1] = P[p * 3 + 1]; cen[c + 2] = P[p * 3 + 2]; cen[c + 3] = x; cen[c + 4] = y; }
  for (let it = 0; it < (o.rounds || 5); it++) {
    dist.fill(1e9);
    for (let c = 0; c < C; c++) { const cx = cen[c * 5 + 3], cy = cen[c * 5 + 4], x0 = Math.max(0, Math.floor(cx - S)), x1 = Math.min(w - 1, Math.ceil(cx + S)), y0 = Math.max(0, Math.floor(cy - S)), y1 = Math.min(h - 1, Math.ceil(cy + S)), a = cen[c * 5], b = cen[c * 5 + 1], d = cen[c * 5 + 2];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const p = y * w + x, e0 = P[p * 3] - a, e1 = P[p * 3 + 1] - b, e2 = P[p * 3 + 2] - d, D = e0 * e0 + e1 * e1 + e2 * e2 + k2 * ((x - cx) * (x - cx) + (y - cy) * (y - cy)); if (D < dist[p]) { dist[p] = D; lab[p] = c; } } }
    const sum = new Float64Array(C * 6);
    for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) { const c = lab[p] * 6; sum[c] += P[p * 3]; sum[c + 1] += P[p * 3 + 1]; sum[c + 2] += P[p * 3 + 2]; sum[c + 3] += x; sum[c + 4] += y; sum[c + 5]++; }
    for (let c = 0; c < C; c++) if (sum[c * 6 + 5]) for (let q = 0; q < 5; q++) cen[c * 5 + q] = sum[c * 6 + q] / sum[c * 6 + 5];
  }
  // 2. blocks: region sums, neighbours, then joining
  const R = []; for (let c = 0; c < C; c++) R.push({ s: [0, 0, 0], n: 0, f: 0, nb: new Set(), into: -1 });
  for (let p = 0; p < n; p++) { const r = R[lab[p]]; r.s[0] += P[p * 3]; r.s[1] += P[p * 3 + 1]; r.s[2] += P[p * 3 + 2]; r.n++; if (subject && subject[p] >= cut) r.f++; }
  for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) { const a = lab[p]; if (x + 1 < w && lab[p + 1] !== a) { R[a].nb.add(lab[p + 1]); R[lab[p + 1]].nb.add(a); } if (y + 1 < h && lab[p + w] !== a) { R[a].nb.add(lab[p + w]); R[lab[p + w]].nb.add(a); } }
  const d2 = (a, b) => { const x = a.s[0] / a.n - b.s[0] / b.n, y = a.s[1] / a.n - b.s[1] / b.n, z = a.s[2] / a.n - b.s[2] / b.n; return x * x + y * y + z * z; };
  const merge = (a, b) => { const A = R[a], B = R[b]; A.s[0] += B.s[0]; A.s[1] += B.s[1]; A.s[2] += B.s[2]; A.n += B.n; A.f += B.f; B.into = a; B.n = 0; for (const q of B.nb) if (q !== a) { R[q].nb.delete(b); R[q].nb.add(a); A.nb.add(q); } A.nb.delete(b); A.nb.delete(a); };
  const j2 = join * join;
  for (;;) { let best = j2, ba = -1, bb = -1; for (let a = 0; a < C; a++) if (R[a].n) for (const b of R[a].nb) if (b > a) { const d = d2(R[a], R[b]); if (d < best) { best = d; ba = a; bb = b; } } if (ba < 0) break; merge(ba, bb); }
  for (;;) { let a = -1; for (let c = 0; c < C; c++) if (R[c].n && R[c].n < speck && R[c].nb.size && (a < 0 || R[c].n < R[a].n)) a = c; if (a < 0) break; let best = 1e9, bb = -1; for (const b of R[a].nb) { const d = d2(R[a], R[b]); if (d < best) { best = d; bb = b; } } merge(bb, a); }
  const root = c => { while (R[c].into >= 0) c = R[c].into; return c; }, blocks = []; const blockOf = new Int32Array(C).fill(-1);
  for (let c = 0; c < C; c++) { const r = root(c); if (blockOf[r] < 0) { blockOf[r] = blocks.length; blocks.push({ s: R[r].s.slice(), n: R[r].n, f: R[r].f, members: [blocks.length] }); } blockOf[c] = blockOf[r]; }
  // 3. main colours: K blocks chosen to cover the range of colours (the heaviest block first, then the block farthest from every
  //    colour chosen so far, heavier blocks preferred); every block then joins the chosen colour nearest to it.
  const wt = g => Math.sqrt(g.n / n) * (1 + (boost - 1) * g.f / g.n), bw = blocks.map(wt), lean = o.lean === undefined ? .5 : o.lean, chosen = [], near = new Float64Array(blocks.length).fill(1e9);
  let at = 0; for (let i = 1; i < blocks.length; i++) if (bw[i] > bw[at]) at = i;
  while (chosen.length < Math.min(K, blocks.length)) { chosen.push(at); for (let i = 0; i < blocks.length; i++) near[i] = Math.min(near[i], d2(blocks[i], blocks[at])); at = 0; let best = -1; for (let i = 0; i < blocks.length; i++) { const sc = Math.sqrt(near[i]) * Math.pow(bw[i], lean); if (sc > best) { best = sc; at = i; } } }
  const G = chosen.map(() => ({ s: [0, 0, 0], n: 0, f: 0, members: [] }));
  blocks.forEach((bl, i) => { let best = 1e9, k = 0; chosen.forEach((c, q) => { const d = d2(bl, blocks[c]); if (d < best) { best = d; k = q; } }); const g = G[k]; g.s[0] += bl.s[0]; g.s[1] += bl.s[1]; g.s[2] += bl.s[2]; g.n += bl.n; g.f += bl.f; g.members.push(i); });
  const groups = G.filter(Boolean).sort((a, b) => b.n - a.n), colourOf = new Int32Array(blocks.length); groups.forEach((g, k) => g.members.forEach(b => { colourOf[b] = k; }));
  const g = v => 255 * Math.min(1, Math.max(0, v <= .0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - .055));
  const rgb = s3 => { const L = s3[0] / value, a = s3[1] / chroma, b = s3[2] / chroma, l = Math.pow(L + .3963377774 * a + .2158037573 * b, 3), mm = Math.pow(L - .1055613458 * a - .0638541728 * b, 3), s = Math.pow(L - .0894841775 * a - 1.291485548 * b, 3); return [g(4.0767416621 * l - 3.3077115913 * mm + .2309699292 * s), g(-1.2684380046 * l + 2.6097574011 * mm - .3413193965 * s), g(-.0041960863 * l - .7034186147 * mm + 1.707614701 * s)]; };
  const ws = groups.map(wt), tot = ws.reduce((a, b) => a + b, 0), labels = new Int32Array(n), blockLabels = new Int32Array(n); for (let p = 0; p < n; p++) { blockLabels[p] = blockOf[lab[p]]; labels[p] = colourOf[blockLabels[p]]; }
  return { colors: groups.map(q => rgb(q.s.map(v => v / q.n))), weights: ws.map(v => v / tot), area: groups.map(q => q.n / n), in_subject: groups.map(q => q.f / q.n), labels, blocks: blocks.length, blockLabels, blockColors: blocks.map(b => rgb(b.s.map(v => v / b.n))) };
}
if (typeof module !== 'undefined') module.exports = blockColours;
