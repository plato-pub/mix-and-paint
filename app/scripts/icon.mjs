// Draws the app icon (five dabs of paint on warm paper) as app-icon.png; `npx tauri icon app-icon.png` makes every size from it.
import fs from 'node:fs'; import zlib from 'node:zlib';
const N = 1024, raw = Buffer.alloc(N * (N * 3 + 1)), bg = [246, 242, 233], dabs = [[[32, 44, 86], 300, 590, 205], [[201, 98, 54], 470, 430, 215], [[232, 196, 120], 650, 560, 200], [[86, 110, 78], 560, 720, 150], [[250, 247, 240], 400, 300, 120]];
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let c = bg;
  for (const [col, cx, cy, r] of dabs) { const d = Math.hypot(x - cx, y - cy), a = Math.max(0, Math.min(1, r - d)), hi = Math.max(0, 1 - Math.hypot(x - cx + r * .35, y - cy + r * .35) / (r * .9)) * .16, shade = Math.max(0, Math.min(1, (d - r * .78) / (r * .22))) * .1;
    if (a > 0) c = c.map((v, i) => v * (1 - a) + Math.min(255, col[i] * (1 - shade) + 255 * hi) * a); }
  raw.set(c.map(Math.round), y * (N * 3 + 1) + 1 + x * 3); }
const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'ascii'); d.copy(b, 8); b.writeUInt32BE(zlib.crc32(b.subarray(4, 8 + d.length)), 8 + d.length); return b; }, head = Buffer.alloc(13); head.writeUInt32BE(N, 0); head.writeUInt32BE(N, 4); head[8] = 8; head[9] = 2;
fs.writeFileSync(new URL('../app-icon.png', import.meta.url), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
