// Tiles and point sticks drawn as SVG. All artwork is drawn here by code.
import { isRed, kind } from './engine.js';

const INK = '#1c2430', RED = '#c3271c', GREEN = '#0b6b4a', BLUE = '#1c4b93';
const DIGITS = '一二三四五六七八九';
const HONORS = '東南西北白發中';

export function tileLabel(t) {
  const k = kind(t);
  if (k >= 27) return HONORS[k - 27];
  return `${isRed(t) ? '赤' : ''}${(k % 9) + 1}${['萬', '筒', '索'][Math.floor(k / 9)]}`;
}

const glyph = (ch, y, size, fill) => `<text x="30" y="${y}" font-size="${size}" fill="${fill}" stroke="${fill}" stroke-width="${size / 45}" text-anchor="middle">${ch}</text>`;

const coin = (x, y, r, color) => {
  const petals = [0, 60, 120, 180, 240, 300].map((a) => {
    const q = (a * Math.PI) / 180;
    return `<circle cx="${(x + Math.cos(q) * r * 0.5).toFixed(1)}" cy="${(y + Math.sin(q) * r * 0.5).toFixed(1)}" r="${(r * 0.15).toFixed(1)}" fill="${color}"/>`;
  }).join('');
  return `<circle cx="${x}" cy="${y}" r="${r * 0.88}" fill="none" stroke="${color}" stroke-width="${r * 0.24}"/>${petals}<circle cx="${x}" cy="${y}" r="${r * 0.2}" fill="${color}"/>`;
};
const bigCoin = () => {
  let s = `<circle cx="30" cy="40" r="22" fill="${GREEN}"/><circle cx="30" cy="40" r="18.5" fill="#fbf9f2"/>`;
  for (let i = 0; i < 12; i++) {
    const q = (i * Math.PI) / 6;
    s += `<circle cx="${(30 + Math.cos(q) * 14.6).toFixed(1)}" cy="${(40 + Math.sin(q) * 14.6).toFixed(1)}" r="2.5" fill="${BLUE}"/>`;
  }
  s += `<circle cx="30" cy="40" r="10" fill="${RED}"/>`;
  for (let i = 0; i < 6; i++) s += `<ellipse cx="30" cy="34.6" rx="1.9" ry="3.6" fill="#fbf9f2" transform="rotate(${i * 60} 30 40)"/>`;
  return `${s}<circle cx="30" cy="40" r="1.8" fill="#fbf9f2"/>`;
};
const PIN = {
  2: [[30, 22, 11, GREEN], [30, 58, 11, BLUE]],
  3: [[15, 17, 9, BLUE], [30, 40, 9, RED], [45, 63, 9, GREEN]],
  4: [[17, 22, 10, BLUE], [43, 22, 10, GREEN], [17, 58, 10, GREEN], [43, 58, 10, BLUE]],
  5: [[15, 18, 8.6, BLUE], [45, 18, 8.6, GREEN], [30, 40, 8.6, RED], [15, 62, 8.6, GREEN], [45, 62, 8.6, BLUE]],
  6: [[18, 16, 8.4, GREEN], [42, 16, 8.4, GREEN], [18, 42, 8.4, RED], [42, 42, 8.4, RED], [18, 64, 8.4, RED], [42, 64, 8.4, RED]],
  7: [[14, 12, 7, GREEN], [30, 20, 7, GREEN], [46, 28, 7, GREEN], [19, 47, 7.6, RED], [41, 47, 7.6, RED], [19, 66, 7.6, RED], [41, 66, 7.6, RED]],
  8: [13, 31, 49, 67].flatMap((y) => [[19, y, 7.4, BLUE], [41, y, 7.4, BLUE]]),
  9: [[15, BLUE], [40, RED], [65, GREEN]].flatMap(([y, c]) => [12, 30, 48].map((x) => [x, y, 7.6, c])),
};
// One bamboo stick: two swollen joints and a light groove.
const stick = (x, y, h, color, turn = 0) => {
  const a = h / 2;
  return `<g transform="translate(${x} ${y}) rotate(${turn})"><path d="M-3.4 ${-a + 2}Q0 ${-a - 1} 3.4 ${-a + 2}Q1.6 ${-a / 2} 3.6 -1.2V1.2Q1.6 ${a / 2} 3.4 ${a - 2}Q0 ${a + 1} -3.4 ${a - 2}Q-1.6 ${a / 2} -3.6 1.2V-1.2Q-1.6 ${-a / 2} -3.4 ${-a + 2}Z" fill="${color}"/><path d="M0 ${-a + 4}V-3M0 3V${a - 4}" stroke="#fbf9f2" stroke-width="1.1" stroke-linecap="round"/></g>`;
};
const SOU = {
  2: [[30, 22, 28, GREEN], [30, 58, 28, GREEN]],
  3: [[30, 22, 28, GREEN], [18, 58, 28, GREEN], [42, 58, 28, GREEN]],
  4: [[18, 22, 28, GREEN], [42, 22, 28, BLUE], [18, 58, 28, BLUE], [42, 58, 28, GREEN]],
  5: [[14, 21, 27, GREEN], [46, 21, 27, BLUE], [30, 40, 27, RED], [14, 59, 27, BLUE], [46, 59, 27, GREEN]],
  6: [13, 30, 47].flatMap((x) => [[x, 22, 28, GREEN], [x, 58, 28, BLUE]]),
  7: [[30, 14, 19, RED], ...[13, 30, 47].flatMap((x) => [[x, 38, 20, GREEN], [x, 63, 20, BLUE]])],
  8: [[11, 22, 27, GREEN], [49, 22, 27, GREEN], [23, 21, 24, GREEN, -32], [37, 21, 24, GREEN, 32], [11, 58, 27, BLUE], [49, 58, 27, BLUE], [23, 59, 24, BLUE, 32], [37, 59, 24, BLUE, -32]],
  9: [[13, BLUE], [30, RED], [47, GREEN]].flatMap(([x, c]) => [15, 40, 65].map((y) => [x, y, 20, c])),
};
const bird = () => `<g><path d="M27 45C16 48 9 58 11 72C15 66 18 64 20 73C23 65 26 63 29 73C31 64 34 60 36 52Z" fill="${GREEN}"/><path d="M15 66C17 58 21 53 27 50M21 68C23 60 26 56 31 52M28 67C29 61 31 57 34 53" stroke="#fbf9f2" stroke-width="1.3" fill="none" stroke-linecap="round"/><path d="M24 47C20 37 25 26 35 24C36 15 45 13 48 19C49 23 47 27 45 30C48 40 42 53 32 53C28 53 25 50 24 47Z" fill="${BLUE}"/><path d="M27 41C31 34 38 33 43 36C42 45 36 49 29 48Z" fill="${GREEN}"/><path d="M30 44Q35 38 41 38M31 46Q36 42 40 42" stroke="#fbf9f2" stroke-width="1.2" fill="none" stroke-linecap="round"/><path d="M48 18L55 21L48 23Z" fill="${RED}"/><circle cx="44" cy="19.5" r="1.7" fill="#fbf9f2"/><path d="M41 14Q38 8 33 9M43 13Q42 7 38 5M45 14Q47 8 45 5" stroke="${RED}" stroke-width="1.7" fill="none" stroke-linecap="round"/><path d="M36 53V63M36 63L31 66M36 63L42 66" stroke="${RED}" stroke-width="2" fill="none" stroke-linecap="round"/></g>`;

export function tileSVG(t) {
  const k = kind(t), red = isRed(t), n = (k % 9) + 1;
  let s = '';
  if (k < 9) s = glyph(DIGITS[k], 36, 33, red ? RED : INK) + glyph('萬', 72, 34, RED);
  else if (k < 18) s = n === 1 ? bigCoin() : PIN[n].map(([x, y, r, c]) => coin(x, y, r, red ? RED : c)).join('');
  else if (k < 27) s = n === 1 ? bird() : SOU[n].map(([x, y, h, c, a]) => stick(x, y, h, red ? RED : c, a)).join('');
  else if (k !== 31) s = glyph(HONORS[k - 27], 57, 49, k === 33 ? RED : k === 32 ? GREEN : INK);
  return `<svg viewBox="0 0 60 80" aria-hidden="true" class="face">${s}</svg>`;
}

const STICKS = [
  [10000, () => [-26, -18, 18, 26].map((x) => dot(x, 0, 2.2, INK)).join('') + [-9, 0, 9].map((x) => dot(x, 0, 2.6, RED)).join('') + [-22, 22].map((x) => dot(x, -2.9, 1.3, RED) + dot(x, 2.9, 1.3, RED)).join('')],
  [5000, () => [-14, -7, 0, 7, 14].map((x) => dot(x, 0, 2.6, RED)).join('')],
  [1000, () => dot(0, 0, 3.4, RED)],
  [100, () => [-9, -3, 3, 9].map((x) => dot(x, -2.3, 1.4, INK) + dot(x, 2.3, 1.4, INK)).join('')],
];
const dot = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
export function stickSVG(value) {
  const art = STICKS.find(([v]) => v === value)[1]();
  return `<svg viewBox="-50 -7 100 14" class="tenbo" aria-hidden="true"><rect x="-49" y="-5.5" width="98" height="12" rx="3" fill="#b9b3a2"/><rect x="-49" y="-6.5" width="98" height="12" rx="3" fill="#fdfbf4"/>${art}</svg>`;
}
/** [[value, count], ...] in the fewest sticks. */
export function toSticks(points) {
  let rest = points;
  return STICKS.map(([v]) => { const n = Math.floor(rest / v); rest -= n * v; return [v, n]; }).filter(([, n]) => n);
}
