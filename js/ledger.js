// Settlement of one game and totals of a score sheet. Pure functions, no DOM.
// Results are integers in tenths of a point (1 pt = 1000 points), so sums stay exact.

export const DEFAULT_LEDGER = {
  4: { seats: 4, start: 25000, ret: 30000, uma: [30, 10, -10, -30], round: 'gosha', tie: 'seat', left: 'top', tobi: 0, tobiZero: false, yakitori: 0, chip: 0 },
  3: { seats: 3, start: 35000, ret: 40000, uma: [20, 0, -20], round: 'none', tie: 'seat', left: 'top', tobi: 0, tobiZero: false, yakitori: 0, chip: 0 },
};

export const oka = (r) => ((r.ret - r.start) * r.seats) / 1000;
export const isBust = (score, r) => (r.tobiZero ? score <= 0 : score < 0);

/** Final points to tenths of pt, by size: -2,500 and 2,500 round alike. */
export function roundScore(score, how) {
  const h = Math.abs(score) / 100;
  if (how === 'none') return score / 100;
  const up = { gosha: h % 10 >= 6, shisha: h % 10 >= 5, floor: false, ceil: h % 10 > 0 }[how];
  const v = (Math.floor(h / 10) + (up ? 1 : 0)) * 10;
  return score < 0 ? -v : v;
}

/** Split a whole number into n whole parts; the first ones take what is left over. */
export function share(total, n) {
  const low = Math.floor(total / n);
  const more = total - low * n;
  return Array.from({ length: n }, (_, i) => low + (i < more ? 1 : 0));
}

/** Ranks (1-based) by score; the seat nearer the first dealer wins ties. Tied seats share a rank with tie: 'split'. */
export function ranksOf(scores, tie) {
  const order = scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a] || a - b);
  const ranks = [];
  order.forEach((i, pos) => {
    const prev = order[pos - 1];
    ranks[i] = tie === 'split' && pos && scores[prev] === scores[i] ? ranks[prev] : pos + 1;
  });
  return { order, ranks };
}

/**
 * scores: final points in seat order from the first dealer.
 * bust: { loserSeat: winnerSeat } (missing: first place). yaki: seats that never won.
 * Returns { ranks, pt, parts } with parts[i] = { base, rank, tobi, yaki } in tenths.
 */
export function settle(scores, r, { bust = {}, yaki = [] } = {}) {
  const n = r.seats;
  const { order, ranks } = ranksOf(scores, r.tie);
  const base = scores.map((s) => roundScore(s, r.round) - r.ret / 100);
  const rank = new Array(n).fill(0);
  const groups = [];
  order.forEach((i, pos) => {
    if (pos && ranks[order[pos - 1]] === ranks[i]) groups.at(-1).push(i); else groups.push([i]);
  });
  let pos = 0;
  const umaSum = Math.round(r.uma.reduce((a, b) => a + b, 0) * 10);
  let others = 0;
  groups.forEach((g, gi) => {
    const sum = Math.round(r.uma.slice(pos, pos + g.length).reduce((a, b) => a + b, 0) * 10);
    pos += g.length;
    if (gi === 0) return;
    share(sum, g.length).forEach((v, j) => { rank[g[j]] = v; others += v + base[g[j]]; });
  });
  // First place takes the rest: uma, oka and whatever rounding left over. Riichi sticks nobody won stay out of the sum.
  const missing = (r.start * n - scores.reduce((a, b) => a + b, 0)) / 100;
  share(umaSum - others - missing, groups[0].length).forEach((v, j) => { const i = groups[0][j]; rank[i] = v - base[i]; });

  const tobi = new Array(n).fill(0), yk = new Array(n).fill(0);
  if (r.tobi) {
    scores.forEach((s, i) => {
      if (!isBust(s, r)) return;
      const to = Number.isInteger(bust[i]) && bust[i] !== i && !isBust(scores[bust[i]], r) ? bust[i] : order[0];
      if (to === i) return;
      tobi[i] -= r.tobi * 10; tobi[to] += r.tobi * 10;
    });
  }
  const birds = [...new Set(yaki)].filter((i) => i >= 0 && i < n);
  if (r.yakitori && birds.length && birds.length < n) {
    const winners = scores.map((_, i) => i).filter((i) => !birds.includes(i));
    birds.forEach((i) => { yk[i] -= r.yakitori * 10; });
    share(birds.length * r.yakitori * 10, winners.length).forEach((v, j) => { yk[winners[j]] += v; });
  }
  const parts = base.map((b, i) => ({ base: b, rank: rank[i], tobi: tobi[i], yaki: yk[i] }));
  return { ranks, pt: parts.map((p) => p.base + p.rank + p.tobi + p.yaki), parts };
}

/** Give leftover riichi sticks to first place; tied leaders share them when ties are split. */
export function addLeftover(scores, points, tie) {
  const { order, ranks } = ranksOf(scores, tie);
  const top = order.filter((i) => ranks[i] === 1);
  const out = scores.slice();
  share(points / 100, top.length).forEach((v, j) => { out[top[j]] += v * 100; });
  return out;
}

/** Whole sheet: per game results, per player totals and statistics. */
export function tally(sheet) {
  const { rules, players } = sheet;
  const rows = players.map((p) => ({ id: p.id, name: p.name, games: 0, sum: 0, chip: 0, adjust: 0, total: 0, places: new Array(rules.seats).fill(0), rankSum: 0, best: null, busts: 0, run: [0] }));
  const by = Object.fromEntries(rows.map((x) => [x.id, x]));
  const games = sheet.games.map((g) => {
    const seat = (id) => g.seats.indexOf(id);
    const bust = Object.fromEntries(Object.entries(g.bust || {}).map(([a, b]) => [seat(a), seat(b)]));
    const res = settle(g.scores, rules, { bust, yaki: (g.yaki || []).map(seat) });
    g.seats.forEach((id, i) => {
      const x = by[id];
      if (!x) return;
      x.games++; x.sum += res.pt[i]; x.places[res.ranks[i] - 1]++; x.rankSum += res.ranks[i];
      x.best = x.best === null ? g.scores[i] : Math.max(x.best, g.scores[i]);
      if (isBust(g.scores[i], rules)) x.busts++;
    });
    rows.forEach((x) => x.run.push(x.sum));
    return { ...g, ...res };
  });
  rows.forEach((x) => {
    x.chip = Math.round((sheet.chips?.[x.id] || 0) * rules.chip * 10);
    x.adjust = Math.round((sheet.adjust?.[x.id] || 0) * 10);
    x.total = x.sum + x.chip + x.adjust;
    x.avg = x.games ? x.rankSum / x.games : null;
  });
  // Only people who have played (or hold chips) are ranked; the others get 0.
  const ranked = rows.filter((x) => x.games || x.total);
  rows.forEach((x) => { x.place = ranked.includes(x) ? ranked.filter((y) => y.total > x.total).length + 1 : 0; });
  return { games, rows };
}

/** Totals over all sheets with this many seats, by player name. */
export function careers(sheets, seats) {
  const by = new Map();
  for (const sheet of sheets) {
    if (sheet.rules.seats !== seats) continue;
    for (const r of tally(sheet).rows) {
      const name = r.name.trim();
      if (!name || !r.place) continue;
      const x = by.get(name) || { name, total: 0, games: 0, rankSum: 0, first: 0, best: null };
      x.total += r.total; x.games += r.games; x.rankSum += r.rankSum; x.first += r.places[0];
      if (r.best !== null) x.best = x.best === null ? r.best : Math.max(x.best, r.best);
      by.set(name, x);
    }
  }
  return [...by.values()].sort((a, b) => b.total - a.total);
}
