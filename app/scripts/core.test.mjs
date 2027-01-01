// Checks of the app's core against the paint data: `npm test` (needs `npm run assets` first).
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
import { build } from 'vite';
const root = fileURLToPath(new URL('..', import.meta.url)), out = root + 'node_modules/.core-test/';
await build({ root, logLevel: 'error', build: { ssr: true, outDir: out, emptyOutDir: true, rollupOptions: { input: { matcher: root + 'src/core/matcher.ts', focus: root + 'src/core/focus.ts', adjust: root + 'src/core/adjust.ts', vendor: root + 'src/core/vendor.js' } } } });
const { Matcher, plausible, sure } = await import(out + 'matcher.js'), F = await import(out + 'focus.js'), A = await import(out + 'adjust.js'), V = await import(out + 'vendor.js');
const P = JSON.parse(fs.readFileSync(root + 'public/data/paints.json')), M = new Matcher(P), find = (brand, name) => P.label.findIndex((n, i) => n === name && P.brand[i] === brand);

test('the matcher finds a paint from label text, with misread letters and a cropped brand', () => {
  const want = find('Gamblin', 'Cadmium Red Light'); assert.ok(want >= 0);
  assert.equal(M.rank(['GAMBLIN', 'Artists Oil Colors', 'Cadmium Red Light'])[0].paint, want);
  assert.equal(M.rank(['amblin', 'Cadmlum Red Lighl'])[0].paint, want);
  assert.deepEqual(M.rank(['zzz qqq']), []);
});
test('label text as the phone reads it: names broken over two lines, cropped brands, and nothing to go on', () => {
  const top = (lines, prefer) => { const m = M.rank(lines, null, 5, prefer)[0]; return plausible(m) ? P.label[m.paint] + ' / ' + P.brand[m.paint] : null; };
  assert.equal(top(['Phthalo', 'Green', 'GAIBII', "ARTIST'S OIL COLORS"], 'Gamblin'), 'Phthalo Green / Gamblin');   // brand unreadable: the photo's other tubes decide
  assert.equal(top(['Chromatic', 'Black', 'GIMBLIN', "A'S OIL COL 'S"]), 'Chromatic Black / Gamblin');
  assert.equal(top(['Ivory Blck', 'AMBLIN', "RTIST'S OIL COLORS", 'Roont Gamb']), 'Ivory Black / Gamblin');
  assert.equal(top(["yne's Gres", 'MBLIN', "T'S OIL COLORS"]), "Payne's Grey / Gamblin");
  assert.equal(top(['AMBLIN', "RTIST'S OIL COLORS", 'Rbüttämblr', '37 m']), null);
  // read at an angle on the phone: three wrong letters in a word, and an apostrophe
  assert.equal(top(['Camblin', 'aTarI os cog', 'Vetiow Ochre', 'Oero Amarilo']), 'Yellow Ochre / Gamblin');
  assert.equal(top(['FAMBLIN', 'TASTS OLL COLAS', 'Venchan Red', 'Roio de Veneca']), 'Venetian Red / Gamblin');
  assert.equal(top(['imble', 'AMTIS', 'Foynes Grey'], 'Gamblin'), "Payne's Grey / Gamblin");
});
test('only a clear winner is ticked without asking', () => {
  assert.equal(sure(M.rank(['GAMBLIN', 'Artists Oil Colors', 'Cadmium Red Light'])), true);
  assert.equal(sure(M.rank(['Gamblin', 'Red'])), false);            // many reds tie
  assert.equal(sure(M.rank(['Cadmium Red Light'])), false);          // no brand: several makers have one
});
test('typed search ranks the brand the user names first', () => {
  const r = M.rank(['williamsburg ultramarine']); assert.equal(P.brand[r[0].paint], 'Williamsburg'); assert.match(P.label[r[0].paint], /Ultramarine/);
});
test('a swatch color breaks a tie between names', () => {
  const blue = M.rank(['Winsor'], [20, 40, 160], 30), red = M.rank(['Winsor'], [200, 30, 30], 30);
  assert.notEqual(blue[0].paint, red[0].paint);
});
// A 40 x 30 picture: gray ground, a red square in the middle, a blue strip on the left edge.
const w = 40, h = 30, px = new Uint8Array(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = x >= 14 && x < 26 && y >= 9 && y < 21 ? [200, 40, 30] : x < 4 ? [30, 60, 190] : [128, 126, 120]; px.set(c, (y * w + x) * 3); }
const B0 = V.blockColours(px, w, h, null, 5), B = { w, h, colors: B0.colors, weights: B0.weights, labels: Uint8Array.from(B0.labels), regions: Uint16Array.from(B0.blockLabels), regionColors: B0.blockColors }, G = F.regions(B);
test('the focus guess picks the thing in the middle, not the border', () => { const m = F.guess(G); assert.equal(m[15 * w + 20], 1); assert.equal(m[2 * w + 35], 0); assert.equal(m[15 * w + 1], 0); });
test('a tap adds the tapped area and keeps what was there', () => { const m = F.include(G, F.guess(G), 1, 15); assert.equal(m[15 * w + 1], 1); assert.equal(m[15 * w + 20], 1); assert.equal(m[2 * w + 35], 0); });
test('a box keeps only the focus inside it, or the whole box when the focus is elsewhere', () => {
  const m = F.within(G, F.guess(G), 0.4, 0.2, 0.9, 0.9); assert.equal(m[15 * w + 20], 1); assert.equal(m[15 * w + 15], 0);
  const n = F.within(G, F.guess(G), 0.7, 0.0, 1, 0.25); assert.equal(n[2 * w + 35], 1); assert.equal(n[15 * w + 20], 0);
});
test('a phone mask of another size is snapped to whole blocks', () => { const src = new Uint8Array(20 * 15); for (let y = 5; y < 10; y++) for (let x = 7; x < 13; x++) src[y * 20 + x] = 255; const m = F.snap(G, src, 20, 15); assert.equal(m[15 * w + 20], 1); assert.equal(m[2 * w + 2], 0); });
// Adjusting a mix: the tubes stay, the colors aimed at move, and common oil practice falls out of holding the other qualities.
const tubes = ['Titanium White', 'Cadmium Yellow Medium', 'Cadmium Red Medium', 'Ultramarine Blue French', 'Burnt Umber', 'Ivory Black'].map(n => find('Williamsburg', n)), E = V.makeEngine(P);
const orange = [200, 110, 50], blue = [60, 80, 150], colors = [orange, blue, [120, 80, 60], [225, 190, 150]], weights = colors.map(() => 0.25), has = (r, t) => r.parts.some(p => p[1] === tubes[t]);
const scale = (quality, only = -1, own = []) => { const stops = new Map(), ends = {}; for (const e of A.stops(E, P, { colors, weights, tubes, adjust: { all: A.NONE, each: {} }, quality, only, own })) e.stop ? stops.set(e.stop.at, e.stop) : ends[e.end] = e; return { stops, ends }; };
test('an adjustment moves the color aimed at one way and holds the rest', () => {
  const L = c => E.lab(c)[0], up = A.shift(orange, { light: 2, warm: 0, strong: 0 }), soft = A.shift(orange, { light: 0, warm: 0, strong: -2 }), chroma = c => Math.hypot(E.lab(c)[1], E.lab(c)[2]);
  assert.ok(L(up) > L(orange) + 4); assert.ok(Math.abs(L(soft) - L(orange)) < 2.5); assert.ok(chroma(soft) < chroma(orange) - 8); assert.deepEqual(A.shift(orange, A.NONE), orange);
  const warm = A.shift(blue, { light: 0, warm: 2, strong: 0 }); assert.ok(warm[0] > blue[0] && warm[2] < blue[2]);
  assert.equal(A.words({ light: 2, warm: -1, strong: 0 }), 'lighter 2, cooler 1');
});
test('the scale keeps the tubes and follows oil practice', () => {
  const light = scale('light'), all = new Set(tubes);
  for (const st of light.stops.values()) for (const r of st.recipes) for (const p of r.parts) assert.ok(all.has(p[1]));
  assert.ok(light.stops.has(2) && light.stops.has(-2));
  const r0 = light.stops.get(0).recipes[0], r2 = light.stops.get(2).recipes[0], rd = light.stops.get(-2).recipes[0];
  assert.ok(E.lab(r2.rgb)[0] > E.lab(r0.rgb)[0] + 3 && E.lab(rd.rgb)[0] < E.lab(r0.rgb)[0] - 3);
  assert.ok(has(r2, 0) && has(r2, 1), 'lighter orange: white together with yellow, not white alone');
  const soft = scale('strong').stops.get(-2).recipes[0]; assert.ok(!has(soft, 5) && (has(soft, 3) || has(soft, 4)), 'softer orange: blue or umber, not black');
  const warm = scale('warm'), tilt = at => warm.stops.get(at).recipes.reduce((t, r) => t + r.rgb[0] - r.rgb[2], 0); assert.ok(tilt(2) > tilt(0) && tilt(-2) < tilt(0), 'warmer and cooler move the painting toward and away from orange');
});
test('one color can be adjusted alone, and a scale ends where the tubes do', () => {
  const one = scale('light', 0), st = one.stops.get(2); assert.ok(E.lab(st.recipes[0].rgb)[0] > E.lab(one.stops.get(0).recipes[0].rgb)[0] + 3);
  assert.deepEqual(st.recipes[2].parts, one.stops.get(0).recipes[2].parts);   // the others stay
  const strong = scale('strong'); assert.ok(!strong.stops.has(4) && strong.ends[1]);   // these tubes cannot be pushed that vivid
});
