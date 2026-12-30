// Score sheets as data: creating, checking, and the flat form used for sharing. Pure functions, no DOM.
import { DEFAULT_LEDGER } from './ledger.js';

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** A new sheet; `from` hands on its rules and the names of its players. */
export const newSheet = (seats = 4, from = null) => ({ id: uid(), at: Date.now(), title: '', date: today(), rules: structuredClone(from?.rules || DEFAULT_LEDGER[seats]), players: from ? from.players.map((p, i) => ({ id: uid() + i, name: p.name })) : Array.from({ length: seats }, (_, i) => ({ id: uid() + i, name: '' })), games: [], chips: {}, adjust: {} });

function validSheet(x) {
  const num = (n) => typeof n === 'number' && Number.isFinite(n);
  const r = x?.rules;
  return !!(x && typeof x.id === 'string' && Array.isArray(x.players) && x.players.length >= 3 && x.players.length <= 16 && x.players.every((p) => typeof p?.id === 'string' && typeof p.name === 'string')
    && r && [3, 4].includes(r.seats) && num(r.start) && num(r.ret) && Array.isArray(r.uma) && r.uma.length === r.seats && r.uma.every(num) && ['none', 'gosha', 'shisha', 'floor', 'ceil'].includes(r.round) && ['seat', 'split'].includes(r.tie) && num(r.tobi) && num(r.yakitori) && num(r.chip)
    && Array.isArray(x.games) && x.games.every((g) => Array.isArray(g?.seats) && g.seats.length === r.seats && new Set(g.seats).size === r.seats && g.seats.every((id) => x.players.some((p) => p.id === id)) && Array.isArray(g.scores) && g.scores.length === r.seats && g.scores.every(num)));
}
const okId = (id) => typeof id === 'string' && /^[\w-]{1,40}$/.test(id) && id !== '__proto__';
/** A sheet from storage or a file with every field checked, or null. Everything the page draws goes through here. */
export function readSheet(x) {
  const one = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  if (!validSheet(x) || !okId(x.id) || !x.players.every((p) => okId(p.id)) || new Set(x.players.map((p) => p.id)).size !== x.players.length) return null;
  const r = x.rules, ids = x.players.map((p) => p.id);
  const nums = (o) => Object.fromEntries(ids.filter((id) => one(o?.[id], 0)).map((id) => [id, o[id]]));
  return {
    id: x.id, at: one(x.at, 0), title: String(x.title ?? '').slice(0, 30), date: /^\d{4}-\d\d-\d\d$/.test(x.date) ? x.date : today(),
    rules: { seats: r.seats, start: r.start, ret: r.ret, uma: [...r.uma], round: r.round, tie: r.tie, left: r.left === 'keep' ? 'keep' : 'top', tobi: Math.max(0, r.tobi), tobiZero: r.tobiZero === true, yakitori: Math.max(0, r.yakitori), chip: Math.max(0, r.chip) },
    players: x.players.map((p) => ({ id: p.id, name: p.name.slice(0, 12) })),
    games: x.games.map((g, i) => ({
      id: okId(g.id) ? g.id : uid(), at: one(g.at, i + 1), seats: [...g.seats], scores: g.scores.map((n) => Math.round(n / 100) * 100),
      bust: Object.fromEntries(Object.entries(g.bust && typeof g.bust === 'object' ? g.bust : {}).filter(([a, b]) => g.seats.includes(a) && g.seats.includes(b))),
      yaki: Array.isArray(g.yaki) ? g.yaki.filter((id) => g.seats.includes(id)) : [],
    })),
    chips: nums(x.chips), adjust: nums(x.adjust),
  };
}

/* Flat form: { 'sheet/m/title': '...', 'sheet/g/<game>': '<json>', ... }. Two people who change different
   entries at the same time both keep their change; for the same entry the later one wins. */
export function flat(sheets, bookName = '') {
  const m = { n: bookName };
  for (const x of sheets) {
    const r = x.rules;
    m[`${x.id}/m/at`] = x.at; m[`${x.id}/m/title`] = x.title; m[`${x.id}/m/date`] = x.date;
    m[`${x.id}/m/rules`] = JSON.stringify([r.seats, r.start, r.ret, r.uma, r.round, r.tie, r.left, r.tobi, r.tobiZero, r.yakitori, r.chip]);
    x.players.forEach((p, i) => { m[`${x.id}/p/${p.id}`] = JSON.stringify([i, p.name]); });
    for (const g of x.games) m[`${x.id}/g/${g.id}`] = JSON.stringify([g.at, g.seats, g.scores, g.bust, g.yaki]);
    for (const [k, o] of [['c', x.chips], ['a', x.adjust]]) for (const p of x.players) if (o[p.id]) m[`${x.id}/${k}/${p.id}`] = o[p.id];
  }
  return m;
}
const parse = (t) => { try { return JSON.parse(t); } catch { return null; } };
/** The reverse of flat(). Entries that make no sense are left out, so a broken one cannot stop the page. */
export function unflat(map) {
  const by = new Map();
  for (const [path, v] of Object.entries(map)) {
    const [sid, part, id, more] = path.split('/');
    if (!okId(sid) || !okId(id) || more !== undefined || !['m', 'p', 'g', 'c', 'a'].includes(part)) continue;
    if (!by.has(sid)) by.set(sid, { m: {}, p: [], g: [], c: {}, a: {} });
    const x = by.get(sid);
    if (part === 'm') x.m[id] = v;
    else if (part === 'c' || part === 'a') x[part][id] = v;
    else { const o = parse(v); if (Array.isArray(o)) x[part].push([id, o]); }
  }
  const sheets = [];
  const order = (a, b) => (a[1][0] - b[1][0]) || (a[0] < b[0] ? -1 : 1);
  for (const [sid, x] of by) {
    const r = parse(x.m.rules);
    if (!Array.isArray(r)) continue;
    const [seats, start, ret, uma, round, tie, left, tobi, tobiZero, yakitori, chip] = r;
    const players = x.p.sort(order).map(([id, o]) => ({ id, name: typeof o[1] === 'string' ? o[1] : '' }));
    const games = x.g.sort(order).map(([id, o]) => ({ id, at: o[0], seats: o[1], scores: o[2], bust: o[3], yaki: o[4] }))
      .filter((g) => Array.isArray(g.seats) && g.seats.length === seats && new Set(g.seats).size === seats && g.seats.every(okId)
        && Array.isArray(g.scores) && g.scores.length === seats && g.scores.every(Number.isFinite));
    // Someone may remove a player while another person records a game with them: keep the game.
    for (const id of new Set(games.flatMap((g) => g.seats))) if (!players.some((p) => p.id === id)) players.push({ id, name: '' });
    const sheet = readSheet({ id: sid, at: x.m.at, title: x.m.title, date: x.m.date, rules: { seats, start, ret, uma, round, tie, left, tobi, tobiZero, yakitori, chip }, players, games, chips: x.c, adjust: x.a });
    if (sheet) sheets.push(sheet);
  }
  return sheets.sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1));
}
/** What has to be sent to turn `from` into `to`. A sheet missing in `to` is only removed when `gone` names it. */
export function changes(from, to, gone = []) {
  const out = {};
  const kept = new Set(Object.keys(to).map((p) => p.split('/')[0]));
  for (const [p, v] of Object.entries(to)) if (from[p] !== v) out[p] = v;
  for (const p of Object.keys(from)) {
    const sid = p.split('/')[0];
    if (p in to || p === 'n') continue;
    if (kept.has(sid)) out[p] = null; else if (gone.includes(sid)) out[sid] = null;
  }
  return out;
}
export function apply(map, patch) {
  const out = { ...map };
  for (const [p, v] of Object.entries(patch)) {
    if (v !== null) { out[p] = v; continue; }
    delete out[p];
    for (const k of Object.keys(out)) if (k.startsWith(`${p}/`)) delete out[k];
  }
  return out;
}
