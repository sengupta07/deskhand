// Small QR encoder: byte mode, error level M, versions 1-5 (up to 84 characters).
const SPEC = { 1: [16, 10, 1], 2: [28, 16, 1], 3: [44, 26, 1], 4: [32, 18, 2], 5: [43, 24, 2] }; // data per block, check per block, blocks
const EXP = [], LOG = []; { let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; } }
const mul = (a, b) => a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0;
function check(data, n) {
  let g = [1]; for (let i = 0; i < n; i++) { const r = Array(g.length + 1).fill(0); g.forEach((c, j) => { r[j] ^= c; r[j + 1] ^= mul(c, EXP[i]); }); g = r; }
  const m = [...data, ...Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const c = m[i]; if (c) g.forEach((x, j) => { m[i + j] ^= mul(x, c); }); }
  return m.slice(data.length);
}
export function qrMatrix(text) {
  const bytes = [...Buffer.from(text)];
  const v = [1, 2, 3, 4, 5].find(k => SPEC[k][0] * SPEC[k][2] >= bytes.length + 2); if (!v) throw new Error('Too long for QR.');
  const [dn, en, blocks] = SPEC[v], total = dn * blocks, size = 17 + 4 * v;
  let bits = '0100' + bytes.length.toString(2).padStart(8, '0') + bytes.map(b => b.toString(2).padStart(8, '0')).join('');
  bits += '0'.repeat(Math.min(4, total * 8 - bits.length)); bits += '0'.repeat((8 - bits.length % 8) % 8);
  const data = bits.match(/.{8}/g).map(b => parseInt(b, 2)); for (let i = 0; data.length < total; i++) data.push(i % 2 ? 0x11 : 0xec);
  const D = Array.from({ length: blocks }, (_, i) => data.slice(i * dn, i * dn + dn)), E = D.map(d => check(d, en)), out = [];
  for (let i = 0; i < dn; i++) D.forEach(d => out.push(d[i])); for (let i = 0; i < en; i++) E.forEach(e => out.push(e[i]));
  const stream = out.map(b => b.toString(2).padStart(8, '0')).join('');
  const m = Array.from({ length: size }, () => Array(size).fill(null)), put = (r, c, x) => { if (r >= 0 && c >= 0 && r < size && c < size) m[r][c] = x; };
  for (const [r, c] of [[0, 0], [0, size - 7], [size - 7, 0]]) for (let i = -1; i < 8; i++) for (let j = -1; j < 8; j++) {
    const e = Math.max(Math.abs(i - 3), Math.abs(j - 3)); put(r + i, c + j, e !== 2 && e < 4 ? 1 : 0); }
  if (v > 1) for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) m[size - 7 + i][size - 7 + j] = Math.max(Math.abs(i), Math.abs(j)) !== 1 ? 1 : 0;
  for (let i = 8; i < size - 8; i++) m[6][i] = m[i][6] = i % 2 ? 0 : 1;
  const fixed = m.map(r => r.map(x => x !== null));
  for (let i = 0; i < 9; i++) { fixed[8][i] = fixed[i][8] = true; if (i < 8) fixed[8][size - 1 - i] = fixed[size - 1 - i][8] = true; }
  let k = 0;
  for (let c = size - 1, up = true; c > 0; c -= 2, up = !up) { if (c === 6) c--; for (let i = 0; i < size; i++) { const r = up ? size - 1 - i : i; for (const cc of [c, c - 1]) if (!fixed[r][cc]) m[r][cc] = (+(stream[k++] ?? 0)) ^ ((r + cc) % 2 === 0 ? 1 : 0); } }
  let f = 0b00000 << 10; for (let i = 14; i >= 10; i--) if (f >> i & 1) f ^= 0x537 << (i - 10); f = ((0b00000 << 10) | f) ^ 0x5412; // level M, mask 0
  const F = i => f >> i & 1;
  for (let i = 0; i < 6; i++) m[i][8] = F(i); m[7][8] = F(6); m[8][8] = F(7); m[8][7] = F(8); for (let i = 9; i < 15; i++) m[8][14 - i] = F(i);
  for (let i = 0; i < 8; i++) m[8][size - 1 - i] = F(i); for (let i = 8; i < 15; i++) m[size - 15 + i][8] = F(i); m[size - 8][8] = 1;
  return m;
}
export function qrSvg(text) {
  const m = qrMatrix(text), n = m.length + 8;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="QR code for pairing"><rect width="${n}" height="${n}" fill="#fff"/><path d="${m.flatMap((r, y) => r.map((x, c) => x ? `M${c + 4} ${y + 4}h1v1h-1z` : '')).join('')}" fill="#000"/></svg>`;
}
