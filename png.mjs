// The brightest point of a small PNG, 0 to 255. A screen that is off or asleep gives 0.
import { inflateSync } from 'node:zlib';
export function brightest(b) {
  let p = 8, w = 0, h = 0, kind = 6; const parts = [];
  while (p < b.length) { const n = b.readUInt32BE(p), t = b.toString('latin1', p + 4, p + 8); if (t === 'IHDR') { w = b.readUInt32BE(p + 8); h = b.readUInt32BE(p + 12); kind = b[p + 17]; } if (t === 'IDAT') parts.push(b.subarray(p + 8, p + 8 + n)); p += 12 + n; }
  const raw = inflateSync(Buffer.concat(parts)), px = kind === 6 ? 4 : 3, row = w * px; let up = Buffer.alloc(row), max = 0;
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)], c = Buffer.from(raw.subarray(y * (row + 1) + 1, (y + 1) * (row + 1)));
    for (let x = 0; x < row; x++) {
      const A = x >= px ? c[x - px] : 0, B = up[x], C = x >= px ? up[x - px] : 0, e = A + B - C, a = Math.abs(e - A), d = Math.abs(e - B), g = Math.abs(e - C);
      c[x] += f === 1 ? A : f === 2 ? B : f === 3 ? (A + B) >> 1 : f === 4 ? (a <= d && a <= g ? A : d <= g ? B : C) : 0;
      if ((px === 3 || x % 4 < 3) && c[x] > max) max = c[x];
    }
    up = c;
  }
  return max;
}
