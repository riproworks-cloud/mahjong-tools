// QR code (byte mode, level M, versions 1-9: up to 180 bytes) as a matrix of booleans or an SVG. No DOM.
const TOTAL = [26, 44, 70, 100, 134, 172, 196, 242, 292];
const ECC = [10, 16, 26, 18, 24, 16, 18, 22, 22];
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5];
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46]];

const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = x & 128 ? (x << 1) ^ 0x11d : x << 1; }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
function ecc(data, n) {
  let gen = [1];
  for (let i = 0; i < n; i++) { const next = [...gen, 0]; gen.forEach((g, j) => { next[j + 1] ^= mul(g, EXP[i]); }); gen = next; }
  const rem = new Array(n).fill(0);
  for (const d of data) { const f = d ^ rem.shift(); rem.push(0); gen.slice(1).forEach((g, j) => { rem[j] ^= mul(g, f); }); }
  return rem;
}
const MASKS = [(r, c) => (r + c) % 2, (r) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2, (r, c) => ((r * c) % 2) + ((r * c) % 3), (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2];

export function qrMatrix(text) {
  const bytes = [...new TextEncoder().encode(text)];
  const v = TOTAL.findIndex((t, i) => t - ECC[i] * BLOCKS[i] - 2 >= bytes.length);
  if (v < 0) throw new Error('too long');
  const room = TOTAL[v] - ECC[v] * BLOCKS[v];
  const bits = [];
  const put = (n, len) => { for (let i = len - 1; i >= 0; i--) bits.push((n >> i) & 1); };
  put(4, 4); put(bytes.length, 8); bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, room * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let i = 0; data.length < room; i++) data.push(i % 2 ? 17 : 236);
  const small = Math.floor(room / BLOCKS[v]), bigFrom = BLOCKS[v] - (room % BLOCKS[v]);
  const blocks = [];
  for (let i = 0, at = 0; i < BLOCKS[v]; i++) { const n = small + (i >= bigFrom ? 1 : 0); blocks.push(data.slice(at, at + n)); at += n; }
  const checks = blocks.map((b) => ecc(b, ECC[v]));
  const all = [];
  for (let i = 0; i <= small; i++) blocks.forEach((b) => { if (i < b.length) all.push(b[i]); });
  for (let i = 0; i < ECC[v]; i++) checks.forEach((b) => all.push(b[i]));

  const size = 21 + v * 4;
  const grid = Array.from({ length: size }, () => new Array(size).fill(false));
  const fixed = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (r, c, on) => { if (r >= 0 && c >= 0 && r < size && c < size) { grid[r][c] = !!on; fixed[r][c] = true; } };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [y, x] of [[3, 3], [3, size - 4], [size - 4, 3]]) for (let r = -4; r <= 4; r++) for (let c = -4; c <= 4; c++) { const d = Math.max(Math.abs(r), Math.abs(c)); set(y + r, x + c, d !== 2 && d !== 4); }
  const last = ALIGN[v].at(-1);
  for (const y of ALIGN[v]) for (const x of ALIGN[v]) {
    if ((y === 6 && (x === 6 || x === last)) || (y === last && x === 6)) continue;
    for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) set(y + r, x + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
  }
  const format = (mask) => {
    let rem = mask; // level M is 00
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    const f = ((mask << 10) | rem) ^ 0x5412, bit = (i) => (f >> i) & 1;
    for (let i = 0; i <= 5; i++) set(i, 8, bit(i));
    set(7, 8, bit(6)); set(8, 8, bit(7)); set(8, 7, bit(8));
    for (let i = 9; i < 15; i++) set(8, 14 - i, bit(i));
    for (let i = 0; i < 8; i++) set(8, size - 1 - i, bit(i));
    for (let i = 8; i < 15; i++) set(size - 15 + i, 8, bit(i));
    set(size - 8, 8, 1);
  };
  format(0);
  if (v >= 6) {
    let rem = v + 1;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1f25);
    const f = ((v + 1) << 12) | rem;
    for (let i = 0; i < 18; i++) { const a = size - 11 + (i % 3), b = Math.floor(i / 3); set(a, b, (f >> i) & 1); set(b, a, (f >> i) & 1); }
  }
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let k = 0; k < size; k++) for (let j = 0; j < 2; j++) {
      const c = right - j, r = ((right + 1) & 2) === 0 ? size - 1 - k : k;
      if (!fixed[r][c] && i < all.length * 8) { grid[r][c] = !!((all[i >> 3] >> (7 - (i & 7))) & 1); i++; }
    }
  }
  const flip = (m) => { for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (!fixed[r][c] && MASKS[m](r, c) === 0) grid[r][c] = !grid[r][c]; };
  let best = 0, low = Infinity;
  for (let m = 0; m < 8; m++) { flip(m); format(m); const p = penalty(grid); if (p < low) { low = p; best = m; } flip(m); }
  flip(best); format(best);
  return grid;
}
function penalty(g) {
  const n = g.length; let p = 0, dark = 0;
  const lines = [...g, ...g.map((_, c) => g.map((row) => row[c]))];
  for (const line of lines) {
    const s = line.map((x) => (x ? '1' : '0')).join('');
    for (const run of s.match(/1{5,}|0{5,}/g) || []) p += run.length - 2;
    for (const pat of ['10111010000', '00001011101']) for (let i = s.indexOf(pat); i >= 0; i = s.indexOf(pat, i + 1)) p += 40;
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    dark += g[r][c] ? 1 : 0;
    if (r + 1 < n && c + 1 < n && g[r][c] === g[r][c + 1] && g[r][c] === g[r + 1][c] && g[r][c] === g[r + 1][c + 1]) p += 3;
  }
  return p + Math.floor(Math.abs((dark * 20) / (n * n) - 10)) * 10;
}
export function qrSVG(text, label = 'QRコード') {
  const g = qrMatrix(text), n = g.length + 8;
  const d = g.flatMap((row, r) => row.map((on, c) => (on ? `M${c + 4} ${r + 4}h1v1h-1z` : ''))).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" class="qr" role="img" aria-label="${label}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#17241f"/></svg>`;
}
