// Riichi hand scoring. Pure functions, no DOM.
// Tile codes: 0-8 man, 9-17 pin, 18-26 sou, 27-30 E S W N, 31-33 haku hatsu chun, 34-36 red 5 of man/pin/sou.

export const DEFAULT_RULES = {
  players: 4,
  kuitan: true,        // open tanyao
  kiriage: false,      // 4han30fu / 3han60fu become mangan
  doubleWindFu: 4,     // fu of a pair that is both round and seat wind: 4 or 2
  kazoe: true,         // 13+ han is a yakuman (otherwise sanbaiman)
  doubleYakuman: false, // suuankou tanki, kokushi 13 waits, junsei chuuren, daisuushii count twice
  stackYakuman: true,  // different yakuman add up
  sanmaTsumo: 'loss',  // 3 players: 'loss' (nobody pays the north share), 'split' (the losers share it) or 'plus' (1000 more each)
  honba: 300,          // value of one honba on ron, 4 players: 300 or 1500
  honba3: 200,         // the same for 3 players: 200, 300 or 1000
};

export const isRed = (t) => t >= 34;
export const kind = (t) => (t >= 34 ? 4 + (t - 34) * 9 : t);
const suit = (k) => (k < 27 ? Math.floor(k / 9) : 3);
const num = (k) => k % 9; // 0-based, suits only
const isHonor = (k) => k >= 27;
const isYaochu = (k) => k >= 27 || num(k) === 0 || num(k) === 8;
const YAOCHU = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
const GREEN = new Set([19, 20, 21, 23, 25, 32]);
const NAMES = ['東', '南', '西', '北', '白', '發', '中'];
export const ceil100 = (n) => Math.ceil(n / 100) * 100;

/** Dora shown by an indicator tile. */
export function doraOf(indicator, players = 4) {
  const k = kind(indicator);
  if (k >= 31) return k === 33 ? 31 : k + 1;
  if (k >= 27) return k === 30 ? 27 : k + 1;
  if (players === 3 && k === 0) return 8; // 2-8 man are not used
  return num(k) === 8 ? k - 8 : k + 1;
}

export function countKinds(tiles) {
  const c = new Array(34).fill(0);
  for (const t of tiles) c[kind(t)]++;
  return c;
}

/** All ways to split `c` into `need` sets and one pair. Each: { pair, sets: [{ type, k }] } */
export function splits(c, need) {
  const out = [];
  const counts = c.slice();
  const walk = (i, sets, pair) => {
    while (i < 34 && counts[i] === 0) i++;
    if (i === 34) {
      if (pair !== null && sets.length === need) out.push({ pair, sets: sets.slice() });
      return;
    }
    if (counts[i] >= 3) {
      counts[i] -= 3; sets.push({ type: 'pon', k: i });
      walk(i, sets, pair);
      sets.pop(); counts[i] += 3;
    }
    if (i < 27 && num(i) <= 6 && counts[i + 1] && counts[i + 2]) {
      counts[i]--; counts[i + 1]--; counts[i + 2]--; sets.push({ type: 'chi', k: i });
      walk(i, sets, pair);
      sets.pop(); counts[i]++; counts[i + 1]++; counts[i + 2]++;
    }
    if (pair === null && counts[i] >= 2) {
      counts[i] -= 2;
      walk(i, sets, i);
      counts[i] += 2;
    }
  };
  walk(0, [], null);
  return out;
}

const isKokushi = (c) => YAOCHU.every((k) => c[k] >= 1) && YAOCHU.reduce((s, k) => s + c[k], 0) === 14;
const isChiitoi = (c) => c.filter((n) => n === 2).length === 7;

export function isWinShape(c, meldCount) {
  if (meldCount === 0 && (isKokushi(c) || isChiitoi(c))) return true;
  return splits(c, 4 - meldCount).length > 0;
}

/** Tile kinds that complete a hand which is one tile short. */
export function waits(tiles, melds = [], players = 4) {
  const c = countKinds(tiles);
  const all = countKinds([...tiles, ...melds.flatMap((m) => m.tiles)]);
  const out = [];
  for (let k = 0; k < 34; k++) {
    if (all[k] >= 4 || (players === 3 && k >= 1 && k <= 7)) continue;
    c[k]++;
    if (isWinShape(c, melds.length)) out.push(k);
    c[k]--;
  }
  return out;
}

/** Points for han and fu (or yakuman multiples). */
export function points({ han = 0, fu = 0, yakuman = 0, dealer, tsumo, honba = 0, sticks = 0 }, rules = DEFAULT_RULES) {
  let base, level = '';
  if (yakuman) { base = 8000 * yakuman; level = ['', '役満', 'ダブル役満', 'トリプル役満'][yakuman] ?? `${yakuman}倍役満`; }
  else if (han >= 13 && rules.kazoe) { base = 8000; level = '数え役満'; }
  else if (han >= 11) { base = 6000; level = '三倍満'; }
  else if (han >= 8) { base = 4000; level = '倍満'; }
  else if (han >= 6) { base = 3000; level = '跳満'; }
  else {
    base = fu * 2 ** (2 + han);
    if (han >= 5 || base >= 2000 || (rules.kiriage && base === 1920)) { base = 2000; level = '満貫'; }
  }
  const players = rules.players;
  const perHonba = players === 3 ? rules.honba3 : rules.honba;
  const res = { base, level, tsumo: !!tsumo, dealer: !!dealer, sticks: sticks * 1000 };
  if (!tsumo) {
    res.hand = ceil100(base * (dealer ? 6 : 4));
    res.ron = res.hand + honba * perHonba;
    res.total = res.ron + res.sticks;
    return res;
  }
  const each = honba * (players === 3 ? { 200: 100, 300: 100, 1000: 500 }[perHonba] : perHonba / 3);
  let fromChild = ceil100(base * (dealer ? 2 : 1));
  let fromDealer = dealer ? 0 : ceil100(base * 2);
  if (players === 3 && rules.sanmaTsumo === 'split') {
    const share = ceil100(fromChild / 2); // the absent north player always pays like a child
    fromChild += share;
    if (!dealer) fromDealer += share;
  } else if (players === 3 && rules.sanmaTsumo === 'plus') {
    fromChild += 1000;
    if (!dealer) fromDealer += 1000;
  }
  const children = players - (dealer ? 1 : 2);
  res.hand = fromChild * children + fromDealer;
  res.fromChild = fromChild + each;
  res.fromDealer = dealer ? 0 : fromDealer + each;
  res.children = children;
  res.total = res.fromChild * children + res.fromDealer + res.sticks;
  return res;
}

const setFu = (s) => {
  if (s.type === 'chi') return 0;
  let f = isYaochu(s.k) ? 4 : 2;
  if (!s.open) f *= 2;
  if (s.type === 'kan') f *= 4;
  return f;
};
const tileName = (k) => (isHonor(k) ? NAMES[k - 27] : `${num(k) + 1}${['萬', '筒', '索'][suit(k)]}`);
const setName = (s) => `${tileName(s.k)}の${s.type === 'kan' ? (s.open ? '明槓' : '暗槓') : (s.open ? '明刻' : '暗刻')}`;

/**
 * Score a finished hand.
 * tiles: closed tiles including the winning tile. melds: [{ type: 'chi'|'pon'|'kan'|'ankan', tiles }].
 * ctx: { tsumo, round, seat (27-30), riichi (0|1|2), open (riichi with the hand shown), ippatsu, rinshan, chankan, last, first, dora: [indicators], ura: [indicators], nuki, honba, sticks }
 */
export function scoreHand({ tiles, win, melds = [], ctx = {}, rules: r = {} }) {
  const rules = { ...DEFAULT_RULES, ...r };
  const need = 14 - melds.length * 3;
  if (tiles.length !== need) return { ok: false, reason: 'count', missing: need - tiles.length };
  const all = [...tiles, ...melds.flatMap((m) => m.tiles)];
  if (countKinds(all).some((n) => n > 4)) return { ok: false, reason: 'five' };
  if (!tiles.some((t) => kind(t) === kind(win))) return { ok: false, reason: 'win' };

  const c = countKinds(tiles);
  const w = kind(win);
  const closed = melds.every((m) => m.type === 'ankan');
  const dealer = ctx.seat === 27;
  const tsumo = !!ctx.tsumo;
  const riichi = closed ? (ctx.riichi || 0) : 0;
  const env = { ...ctx, hasMeld: melds.length > 0, tsumo, dealer, closed, riichi, w, rules, all: countKinds(all) };
  const openSets = melds.map((m) => ({
    type: m.type === 'ankan' ? 'kan' : m.type,
    k: Math.min(...m.tiles.map(kind)),
    open: m.type !== 'ankan',
  }));

  const candidates = [];
  if (melds.length === 0 && isKokushi(c)) candidates.push({ form: 'kokushi', thirteen: c[w] === 2 });
  if (melds.length === 0 && isChiitoi(c)) candidates.push({ form: 'chiitoi' });
  for (const s of splits(c, 4 - melds.length)) {
    if (s.pair === w) candidates.push({ form: 'std', pair: s.pair, sets: [...s.sets.map((x) => ({ ...x, open: false })), ...openSets], wait: 'tanki' });
    s.sets.forEach((x, i) => {
      if (x.type === 'pon' ? x.k !== w : w < x.k || w > x.k + 2) return;
      if (s.sets.findIndex((y) => y.type === x.type && y.k === x.k) !== i) return;
      const sets = s.sets.map((y, j) => ({ ...y, open: j === i && y.type === 'pon' && !tsumo }));
      let wait = 'shanpon';
      if (x.type === 'chi') {
        const at = w - x.k;
        wait = at === 1 ? 'kanchan' : (at === 2 && num(x.k) === 0) || (at === 0 && num(x.k) === 6) ? 'penchan' : 'ryanmen';
      }
      candidates.push({ form: 'std', pair: s.pair, sets: [...sets, ...openSets], wait });
    });
  }
  if (!candidates.length) return { ok: false, reason: 'shape' };

  let best = null;
  for (const cand of candidates) {
    const e = evaluate(cand, env);
    const p = e.yaku.length ? points({ ...e, dealer, tsumo, honba: ctx.honba, sticks: ctx.sticks }, rules) : { base: -1 };
    // A real yakuman goes before a counted one of the same value.
    const key = [p.base, e.yakuman, e.han, e.fu];
    const at = best ? key.findIndex((x, i) => x !== best.key[i]) : 0;
    if (!best || (at >= 0 && key[at] > best.key[at])) best = { key, e, p };
  }
  const { e, p } = best;
  if (!e.yaku.length) return { ok: false, reason: 'noyaku', fu: e.fu, fuParts: e.fuParts };
  return { ok: true, ...e, pay: p };

  function evaluate(cand, v) {
    const { fu, parts, pinfu } = countFu(cand, v);
    const ym = yakumanOf(cand, v);
    if (ym.length) {
      const sum = ym.reduce((s, y) => s + y.times, 0);
      const times = rules.stackYakuman ? sum : Math.max(...ym.map((y) => y.times));
      return { yaku: ym, yakuman: times, han: 0, fu, fuParts: parts };
    }
    const yaku = yakuOf(cand, v, pinfu);
    if (!yaku.length) return { yaku, yakuman: 0, han: 0, fu, fuParts: parts };
    const count = (inds) => (inds || []).reduce((s, d) => {
      const k = doraOf(d, rules.players);
      return s + v.all[k] + (k === 30 ? (ctx.nuki || 0) : 0);
    }, 0);
    const extra = [
      ['ドラ', count(ctx.dora)],
      ['裏ドラ', riichi ? count(ctx.ura) : 0],
      ['赤ドラ', all.filter(isRed).length],
      ['抜きドラ', rules.players === 3 ? (ctx.nuki || 0) : 0],
    ].filter(([, n]) => n).map(([name, han]) => ({ name, han, dora: true }));
    const list = [...yaku, ...extra];
    return { yaku: list, yakuman: 0, han: list.reduce((s, y) => s + y.han, 0), fu, fuParts: parts };
  }
}

function countFu(cand, v) {
  if (cand.form === 'kokushi') return { fu: 0, parts: [], pinfu: false };
  if (cand.form === 'chiitoi') return { fu: 25, parts: [['七対子（固定）', 25]], pinfu: false };
  const parts = [['副底', 20]];
  for (const s of cand.sets) { const f = setFu(s); if (f) parts.push([setName(s), f]); }
  const p = cand.pair;
  let pairFu = 0;
  if (p >= 31) pairFu = 2;
  else if (p === v.round && p === v.seat) pairFu = v.rules.doubleWindFu;
  else if (p === v.round || p === v.seat) pairFu = 2;
  if (pairFu) parts.push([`${tileName(p)}の雀頭`, pairFu]);
  if (['tanki', 'kanchan', 'penchan'].includes(cand.wait)) parts.push([{ tanki: '単騎待ち', kanchan: '嵌張待ち', penchan: '辺張待ち' }[cand.wait], 2]);
  const plain = parts.length === 1;
  const pinfu = plain && v.closed && cand.sets.every((s) => s.type === 'chi') && cand.wait === 'ryanmen';
  if (v.tsumo) { if (!pinfu) parts.push(['ツモ', 2]); }
  else if (v.closed) parts.push(['門前ロン', 10]);
  else if (plain) parts.push(['鳴いた平和形', 10]);
  const raw = parts.reduce((s, x) => s + x[1], 0);
  return { fu: Math.ceil(raw / 10) * 10, parts, pinfu };
}

function yakumanOf(cand, v) {
  const out = [];
  const twice = v.rules.doubleYakuman ? 2 : 1;
  const add = (name, times = 1) => out.push({ name, times });
  const kinds = v.all.map((n, k) => (n ? k : -1)).filter((k) => k >= 0);
  if (v.first && v.tsumo && !v.hasMeld) add(v.dealer ? '天和' : '地和');
  if (cand.form === 'kokushi') { if (cand.thirteen) add('国士無双十三面待ち', twice); else add('国士無双'); return out; }
  if (kinds.every(isHonor)) add('字一色');
  if (cand.form === 'chiitoi') return out;
  const pons = cand.sets.filter((s) => s.type !== 'chi');
  const has = (k) => pons.some((s) => s.k === k);
  if (pons.length === 4 && pons.every((s) => !s.open)) { if (cand.wait === 'tanki') add('四暗刻単騎', twice); else add('四暗刻'); }
  if ([31, 32, 33].every(has)) add('大三元');
  const winds = [27, 28, 29, 30].filter(has).length;
  if (winds === 4) add('大四喜', twice);
  else if (winds === 3 && cand.pair >= 27 && cand.pair <= 30) add('小四喜');
  if (kinds.every((k) => GREEN.has(k))) add('緑一色');
  if (kinds.every((k) => !isHonor(k) && isYaochu(k))) add('清老頭');
  if (cand.sets.filter((s) => s.type === 'kan').length === 4) add('四槓子');
  if (cand.sets.every((s) => s.type !== 'kan') && v.closed && kinds.every((k) => k < 27 && suit(k) === suit(kinds[0]))) {
    const b = suit(kinds[0]) * 9;
    const n = v.all.slice(b, b + 9);
    const shape = [3, 1, 1, 1, 1, 1, 1, 1, 3];
    if (n.every((x, i) => x >= shape[i])) {
      if (n[v.w - b] - 1 === shape[v.w - b]) add('純正九蓮宝燈', twice); else add('九蓮宝燈');
    }
  }
  return out;
}

function yakuOf(cand, v, pinfu) {
  const out = [];
  const add = (name, han) => out.push({ name, han });
  const down = (h) => (v.closed ? h : h - 1);
  if (v.riichi) { const open = v.open ? 1 : 0; add(`${v.riichi === 2 ? 'ダブル' : ''}${open ? 'オープン' : ''}立直`, v.riichi + open); }
  if (v.riichi && v.ippatsu) add('一発', 1);
  if (v.closed && v.tsumo) add('門前清自摸和', 1);
  if (v.tsumo && v.rinshan) add('嶺上開花', 1);
  if (!v.tsumo && v.chankan) add('槍槓', 1);
  if (v.last && !(v.tsumo && v.rinshan) && !(!v.tsumo && v.chankan)) add(v.tsumo ? '海底摸月' : '河底撈魚', 1);
  const kinds = v.all.map((n, k) => (n ? k : -1)).filter((k) => k >= 0);
  if (kinds.every((k) => !isYaochu(k)) && (v.closed || v.rules.kuitan)) add('断么九', 1);
  const suits = new Set(kinds.filter((k) => k < 27).map(suit));
  const honors = kinds.some(isHonor);
  if (suits.size === 1) { if (honors) add('混一色', down(3)); else add('清一色', down(6)); }
  const allYao = kinds.every(isYaochu);
  if (allYao) add('混老頭', 2);
  if (cand.form === 'chiitoi') { add('七対子', 2); return out; }

  const chis = cand.sets.filter((s) => s.type === 'chi').map((s) => s.k);
  const pons = cand.sets.filter((s) => s.type !== 'chi');
  if (pinfu) add('平和', 1);
  if (v.closed) {
    const seen = {};
    chis.forEach((k) => { seen[k] = (seen[k] || 0) + 1; });
    const twins = Object.values(seen).reduce((s, n) => s + Math.floor(n / 2), 0);
    if (twins === 2) add('二盃口', 3); else if (twins === 1) add('一盃口', 1);
  }
  for (const s of pons) {
    if (s.k >= 31) add(`役牌 ${tileName(s.k)}`, 1);
    if (s.k === v.round) add(`場風 ${tileName(s.k)}`, 1);
    if (s.k === v.seat) add(`自風 ${tileName(s.k)}`, 1);
  }
  if (chis.some((k) => k < 9 && chis.includes(k + 9) && chis.includes(k + 18))) add('三色同順', down(2));
  if ([0, 9, 18].some((b) => [0, 3, 6].every((d) => chis.includes(b + d)))) add('一気通貫', down(2));
  const ponKs = pons.map((s) => s.k);
  if (ponKs.some((k) => k < 9 && ponKs.includes(k + 9) && ponKs.includes(k + 18))) add('三色同刻', 2);
  if (pons.length === 4) add('対々和', 2);
  if (pons.filter((s) => !s.open).length === 3) add('三暗刻', 2);
  if (pons.filter((s) => s.type === 'kan').length === 3) add('三槓子', 2);
  if (ponKs.filter((k) => k >= 31).length === 2 && cand.pair >= 31) add('小三元', 2);
  if (!allYao && chis.length && isYaochu(cand.pair) && cand.sets.every((s) => (s.type === 'chi' ? num(s.k) === 0 || num(s.k) === 6 : isYaochu(s.k)))) {
    if (honors) add('混全帯么九', down(2)); else add('純全帯么九', down(3));
  }
  return out;
}
