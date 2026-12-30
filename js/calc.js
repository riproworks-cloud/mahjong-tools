// Point calculator page: build a hand from tiles, or start from han and fu.
import { scoreHand, points, waits, kind, isRed, countKinds } from './engine.js';
import { tileSVG, tileLabel, stickSVG, toSticks } from './tiles.js';
import { $, esc, fmt, load, save, loadRules, saveRules, toast, seg, stepper, paint } from './common.js';

const root = $('#calc'), dock = $('#dock');
const empty = (keep = {}) => ({ hand: [], win: null, melds: [], dora: [], ura: [], tsumo: false, round: 27, seat: 28, riichi: 0, open: false, ippatsu: false, last: false, rinshan: false, chankan: false, first: false, honba: 0, sticks: 0, nuki: 0, ...keep });
const sample = () => empty({ hand: [1, 2, 3, 12, 35, 14, 20, 21, 22, 24, 25, 16, 16], win: 23, riichi: 1, dora: [15], sample: true });
const COUNT0 = { han: 3, fu: 30, dealer: false, tsumo: false, closed: true, sets: {}, head: 0, wait: 0, honba: 0, sticks: 0, useCount: false };
const rules = loadRules();
let s = clean(load('hand', null)) || sample();
let q = cleanCount(load('hanfu', null) || {});
let mode = load('calcmode', 'hand') === 'hanfu' ? 'hanfu' : 'hand';
let dest = 'hand', red = false, pickWin = false, countOpen = q.useCount;
let mood = 'idle', lastMood = 'idle'; // which of the dragon-tile girls stands by the hand
let riichiSet = false; // riichi was chosen by the player, not only by the sample hand
let childSeat = 28; // seat to go back to when switching from dealer to non-dealer

function clean(v) {
  if (!v || !Array.isArray(v.hand) || !Array.isArray(v.melds)) return null;
  const ok = (t) => Number.isInteger(t) && t >= 0 && t <= 36;
  const lists = [v.hand, v.dora, v.ura, ...v.melds.map((m) => m?.tiles)];
  if (!lists.every((l) => Array.isArray(l) && l.every(ok)) || !(v.win === null || ok(v.win))) return null;
  const out = empty();
  for (const [k, d] of Object.entries(out)) if (typeof v[k] === typeof d || k === 'win') out[k] = v[k];
  if (v.sample === true) out.sample = true;
  const int = (k, lo, hi) => { if (!Number.isInteger(out[k]) || out[k] < lo || out[k] > hi) out[k] = empty()[k]; };
  int('round', 27, 30); int('seat', 27, 30); int('riichi', 0, 2); int('honba', 0, 20); int('sticks', 0, 20); int('nuki', 0, 4);
  const size = { chi: 3, pon: 3, kan: 4, ankan: 4 };
  if (!out.melds.every((m) => m.tiles.length === size[m.type]) || out.hand.length > 13 - out.melds.length * 3) return null;
  return out;
}
function cleanCount(v) {
  const out = { ...COUNT0, sets: {} };
  for (const k of Object.keys(COUNT0)) if (k !== 'sets' && typeof v[k] === typeof COUNT0[k]) out[k] = v[k];
  if (![1, 2, 3, 4, 5, 6, 8, 11, 13, 14].includes(out.han)) out.han = COUNT0.han;
  if (![20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110].includes(out.fu)) out.fu = COUNT0.fu;
  if (![0, 2, 4].includes(out.head)) out.head = 0;
  if (![0, 2].includes(out.wait)) out.wait = 0;
  for (const k of ['honba', 'sticks']) if (!Number.isInteger(out[k]) || out[k] < 0 || out[k] > 20) out[k] = 0;
  let n = 0;
  for (const [k, x] of Object.entries(v.sets || {})) if (Number.isInteger(x) && x > 0 && n + x <= 4) { out.sets[k] = x; n += x; }
  return out;
}
/** Drop settings that the current hand or player count no longer allows. Runs before every render. */
function tidy() {
  if (rules.players === 3) {
    if ([...everything()].some(sanmaBad) || s.melds.some((m) => m.type === 'chi')) {
      s = empty(); dest = 'hand';
      toast('3人打ちで使わない牌があったので、手牌を空にしました');
    }
    if (s.round === 30) s.round = 27;
    if (s.seat === 30) s.seat = 29;
    if (dest === 'chi') dest = 'hand';
  } else s.nuki = 0;
  if (s.melds.some((m) => m.type !== 'ankan')) s.riichi = 0;
  if (!s.riichi) { s.open = s.ippatsu = false; s.ura = []; if (dest === 'ura') dest = 'hand'; }
  if (!hasKan() && !s.nuki) s.rinshan = false;
  if (s.rinshan) s.ippatsu = false;
  if (!canChankan()) s.chankan = false;
  if (s.melds.length || s.nuki) s.first = false;
  if (s.win === null) pickWin = false;
  if (rules.doubleWindFu === 2 && q.head === 4) q.head = 2;
}
const hasKan = () => s.melds.some((m) => m.type === 'kan' || m.type === 'ankan');
// The robbed kan holds the other three copies, so nobody else can show one.
const canChankan = () => !s.tsumo && (s.win === null || countKinds(everything())[kind(s.win)] === 1);
const order = (t) => kind(t) + (isRed(t) ? 0.5 : 0);
const cap = () => 13 - s.melds.length * 3;
const used = () => [...s.hand, ...(s.win === null ? [] : [s.win]), ...s.melds.flatMap((m) => m.tiles)];
const everything = () => [...used(), ...s.dora, ...s.ura, ...Array(rules.players === 3 ? s.nuki : 0).fill(30)];
// Red fives in the set: one 5-man, two 5-pin, one 5-sou.
const redMax = (t) => (kind(t) === 13 ? 2 : 1);
const same = (list, t) => list.filter((x) => x === t).length;
const left = (t) => {
  const all = everything();
  const n = 4 - countKinds(all)[kind(t)];
  return isRed(t) ? Math.min(n, redMax(t) - same(all, t)) : n;
};
const sanmaOut = (k) => rules.players === 3 && k >= 1 && k <= 7;
const withRed = (k) => (red && [4, 13, 22].includes(k) ? 34 + (k - 4) / 9 : k);

const DEST = [['hand', '手牌'], ['chi', 'チー'], ['pon', 'ポン'], ['kan', '明槓'], ['ankan', '暗槓'], ['dora', 'ドラ表示牌'], ['ura', '裏ドラ']];

function put(k) {
  if (s.sample) s = empty({ round: s.round, seat: s.seat, tsumo: s.tsumo, honba: s.honba, sticks: s.sticks, nuki: s.nuki, ...(riichiSet ? { riichi: s.riichi, open: s.open, ippatsu: s.ippatsu } : {}) });
  const t = withRed(k);
  if (dest === 'hand') {
    if (left(t) < 1) return toast(isRed(t) ? '赤5はもう使っています' : 'この牌は4枚使っています');
    if (s.hand.length < cap()) s.hand.push(t);
    else if (s.win === null) s.win = t;
    else return toast('手牌がそろっています。外す牌を押してください');
  } else if (dest === 'dora' || dest === 'ura') {
    if (left(t) < 1) return toast('この牌は4枚使っています');
    if (s[dest].length >= 5) return toast('表示牌は5枚までです');
    s[dest].push(t);
  } else call(k);
}

function call(k) {
  if (s.melds.length >= 4) return toast('鳴きは4組までです');
  let kinds;
  if (dest === 'chi') {
    if (k >= 27) return toast('字牌はチーできません');
    const b = k - Math.max(0, (k % 9) - 6);
    kinds = [b, b + 1, b + 2];
  } else kinds = Array(dest === 'pon' ? 3 : 4).fill(k);
  const prev = structuredClone(s);
  const tiles = kinds.map((x) => x);
  if (red) { const i = tiles.findIndex((x) => [4, 13, 22].includes(x)); if (i >= 0 && left(withRed(tiles[i])) > 0) tiles[i] = withRed(tiles[i]); }
  // A full hand gives up the tiles that are being called.
  const over = () => s.hand.length > 13 - (s.melds.length + 1) * 3;
  const now = countKinds(everything());
  if (over() || s.win !== null || countKinds(tiles).some((n, i) => n && n + now[i] > 4)) {
    if (s.win !== null) { s.hand.push(s.win); s.win = null; }
    for (const [j, x] of tiles.entries()) {
      let i = s.hand.indexOf(x);
      if (i < 0) i = s.hand.findIndex((y) => kind(y) === kind(x));
      if (i >= 0) [tiles[j]] = s.hand.splice(i, 1); // a red five stays red in the meld
    }
  }
  const room = 13 - (s.melds.length + 1) * 3;
  if (s.hand.length === room + 1) s.win = s.hand.pop();
  if (s.hand.length > room) { s = prev; return toast('先に手牌を減らしてください'); }
  const need = countKinds(tiles), have = countKinds(everything());
  if (need.some((n, i) => n && n + have[i] > 4) || tiles.some((x) => isRed(x) && same(everything(), x) + same(tiles, x) > redMax(x))) { s = prev; return toast('同じ牌が4枚を超えます'); }
  s.melds.push({ type: dest, tiles });
  dest = 'hand';
}

// Calls may take tiles out of the hand, so only tiles lying elsewhere count against them.
function canPress(k, t) {
  if (!['chi', 'pon', 'kan', 'ankan'].includes(dest)) return left(t) > 0;
  if (dest === 'chi') return k < 27;
  const inHand = [...s.hand, s.win].filter((x) => x !== null && kind(x) === k).length;
  return left(k) + inHand >= (dest === 'pon' ? 3 : 4);
}

const face = (t, attrs = '', cls = '') => `<button type="button" class="tile ${cls}" ${attrs}>${tileSVG(t)}</button>`;
const still = (t, cls = '') => `<span class="tile ${cls}" role="img" aria-label="${tileLabel(t)}">${tileSVG(t)}</span>`;

function handView() {
  s.hand.sort((a, b) => order(a) - order(b));
  const need = cap();
  const verb = pickWin ? 'を和了牌にする' : 'を外す';
  const tiles = s.hand.map((t, i) => face(t, `data-act="tile" data-i="${i}" aria-label="${tileLabel(t)}${verb}"`)).join('');
  const slots = '<span class="slot"></span>'.repeat(Math.max(0, need - s.hand.length));
  const win = s.win === null ? '<span class="slot"></span>' : face(s.win, `data-act="win" aria-label="和了牌 ${tileLabel(s.win)}を外す"`);
  const melds = s.melds.map((m, i) => {
    const ts = m.tiles.map((t, j) => {
      if (m.type === 'ankan' && (j === 0 || j === 3)) return '<span class="tile down" aria-hidden="true"></span>';
      const cls = j === 0 && m.type !== 'ankan' ? 'side' : '';
      return [4, 13, 22].includes(kind(t)) ? face(t, `data-act="red" data-i="${i}" data-t="${j}" aria-label="${tileLabel(t)} 赤にする・戻す"`, cls) : still(t, cls);
    }).join('');
    return `<div class="meld">${ts}<button type="button" class="rm" data-act="unmeld" data-i="${i}" aria-label="${DEST.find((d) => d[0] === m.type)[1]}を外す">×</button></div>`;
  }).join('');
  let foot;
  if (s.sample) foot = '例の手牌です。牌を押すと新しく並べます。';
  else if (pickWin) foot = '和了牌にする牌を押してください。';
  else if (s.hand.length < need) foot = `あと${need - s.hand.length + (s.win === null ? 1 : 0)}枚`;
  else if (s.win === null) {
    const w = waits(s.hand, s.melds, rules.players);
    foot = w.length ? `<span class="waits" style="--n:${w.length}">待ち ${w.map((k) => face(k, `data-act="wait" data-t="${k}" aria-label="${tileLabel(k)}で和了"`)).join('')}</span>` : 'テンパイしていません。';
  } else foot = '右端の牌が和了牌です。';
  return `<div class="tray"><div class="hand">${tiles}${slots}<span class="win">${win}</span></div><div class="melds">${melds}</div>
  <div class="trayfoot"><i class="girl ${mood}${mood === lastMood ? '' : ' hop'}" aria-hidden="true"></i><span>${foot}</span><span class="btns"><button type="button" class="btn" data-act="pickwin" aria-pressed="${pickWin}" ${s.win !== null && s.hand.length === need && !s.sample ? '' : 'disabled'}>${pickWin ? 'やめる' : '和了牌を変える'}</button><button type="button" class="btn" data-act="clear">空にする</button></span></div></div>
  <div class="dest" role="group" aria-label="牌の入れ先">${DEST.filter(([v]) => !(v === 'chi' && rules.players === 3)).map(([v, t]) => `<button type="button" data-act="dest" data-v="${v}" aria-pressed="${dest === v}" ${v === 'ura' && !s.riichi ? 'disabled' : ''}>${t}</button>`).join('')}</div>
  <div class="picker">${Array.from({ length: 34 }, (_, k) => { const t = withRed(k); return face(t, `data-act="put" data-t="${k}" aria-label="${tileLabel(t)}" ${sanmaOut(k) || !canPress(k, t) ? 'disabled' : ''}`); }).join('')}</div></div>`;
}

function payView(p, honba) {
  const rows = [];
  const sticks = (n) => `<div class="sticks">${toSticks(n).map(([v, c]) => `<span>${stickSVG(v)}×${c}</span>`).join('')}</div>`;
  if (!p.tsumo) rows.push(['放銃した人が払う', p.ron]);
  else if (p.dealer) rows.push([`子 ${p.children}人がそれぞれ払う`, p.fromChild]);
  else { rows.push(['親が払う', p.fromDealer]); rows.push([p.children > 1 ? `子 ${p.children}人がそれぞれ払う` : '子が払う', p.fromChild]); }
  const extra = [honba ? `${honba}本場を含む` : '', p.sticks ? `ほかに供託 ${fmt(p.sticks)}点を受け取る` : ''].filter(Boolean).join('。');
  return `<ul class="pays">${rows.map(([n, v]) => `<li><span>${n}</span><b>${fmt(v)}</b>${sticks(v)}</li>`).join('')}</ul>${extra ? `<p class="note">${extra}</p>` : ''}`;
}
const short = (p) => (!p.tsumo ? 'ロン' : p.dealer ? `${fmt(p.fromChild)}オール` : `${fmt(p.fromChild)}・${fmt(p.fromDealer)}`);

function slipView() {
  let who, head, body = '', d;
  lastMood = mood; mood = 'idle';
  if (mode === 'hand') {
    const dealer = s.seat === 27;
    who = [`${dealer ? '親' : '子'}の${s.tsumo ? 'ツモ' : 'ロン'}`, `${'東南西北'[s.round - 27]}場 ${'東南西北'[s.seat - 27]}家`];
    const r = s.win === null || s.hand.length < cap() ? null : scoreHand({ tiles: [...s.hand, s.win], win: s.win, melds: s.melds, ctx: s, rules });
    if (!r) {
      const n = cap() - s.hand.length + (s.win === null ? 1 : 0);
      head = `<p class="big msg">あと${n}枚で計算します</p>`; d = ['手牌', `あと${n}枚`];
    } else if (!r.ok) {
      mood = 'sad';
      const m = r.reason === 'noyaku' ? '役がありません' : '和了の形になっていません';
      head = `<p class="big msg">${m}</p>`; d = ['計算できません', m];
      if (r.reason === 'noyaku') body = `<p class="note">形はそろっています。立直や自風などの条件を確かめてください。${s.melds.some((x) => x.type !== 'ankan') ? '鳴いた手では平和・一盃口は付きません。' : ''}</p>`;
    } else {
      const p = r.pay;
      mood = p.level.includes('役満') ? 'trio' : p.level ? 'wow' : 'happy';
      const sub = r.yakuman ? p.level : `${r.han}翻 ${r.fu}符${p.level ? `　${p.level}` : ''}`;
      head = `<p class="level">${sub}</p><p class="big">${fmt(p.total)}<small>点</small></p>`;
      body = `${payView(p, s.honba)}<ul class="yaku">${r.yaku.map((y) => `<li><span>${esc(y.name)}</span><b>${r.yakuman ? (y.times > 1 ? 'ダブル役満' : '役満') : `${y.han}<i>翻</i>`}</b></li>`).join('')}</ul>${r.yakuman ? '' : `<p class="sum"><span>合計</span><span>${r.han}翻</span></p>`}${fuView(r)}`;
      d = [`${sub}<br>${short(p)}`, fmt(p.total)];
    }
  } else {
    const fu = q.useCount ? countedFu().fu : q.fu;
    who = [`${q.dealer ? '親' : '子'}の${q.tsumo ? 'ツモ' : 'ロン'}`, ''];
    const bad = q.han < 5 ? hanfuError(q.han, fu, q.tsumo) : '';
    if (bad) { head = `<p class="big msg">${bad}</p>`; d = ['計算できません', bad]; } else {
      const p = points({ han: q.han, fu, dealer: q.dealer, tsumo: q.tsumo, honba: q.honba, sticks: q.sticks, yakuman: q.han === 14 ? 1 : 0 }, rules);
      const sub = `${q.han === 14 ? '' : `${q.han}翻`}${q.han < 5 ? ` ${fu}符` : ''}${p.level ? `　${p.level}` : ''}`;
      head = `<p class="level">${sub}</p><p class="big">${fmt(p.total)}<small>点</small></p>`; body = payView(p, q.honba);
      d = [`${sub}<br>${short(p)}`, fmt(p.total)];
    }
  }
  const isMsg = head.includes('msg');
  dock.innerHTML = `<span>${d[0]}</span><b class="${isMsg ? 'msg' : ''}">${d[1]}${isMsg ? '' : '点'}</b>`;
  return `<div class="slip" id="slip" aria-live="polite"><p class="who"><span>${who[0]}</span><span>${who[1]}</span></p><div class="in">${head}${body}</div></div>`;
}
const fuView = (r) => {
  if (r.yakuman || !r.fuParts.length) return '';
  const raw = r.fuParts.reduce((a, x) => a + x[1], 0);
  return `<details class="fudetail" ${fuOpen ? 'open' : ''}><summary>符の内訳</summary><ul class="fuparts">${r.fuParts.map(([n, f]) => `<li><span>${n}</span><b>${f}</b></li>`).join('')}</ul><p class="sum"><span>合計 ${raw}符</span><span>${raw === r.fu ? '' : '切り上げて'}${r.fu}符</span></p></details>`;
};
let fuOpen = false;

function hanfuError(han, fu, tsumo) {
  if (fu === 20 && !tsumo) return '20符はツモの平和だけです';
  if (fu === 20 && han < 2) return '20符は2翻からです';
  if (fu === 25 && han < (tsumo ? 3 : 2)) return `七対子の${tsumo ? 'ツモは3' : 'ロンは2'}翻からです`;
  return '';
}

const SETS = [['mk2', '中張牌の明刻', 2], ['ak2', '中張牌の暗刻', 4], ['mk1', '么九牌の明刻', 4], ['ak1', '么九牌の暗刻', 8], ['mc2', '中張牌の明槓', 8], ['ac2', '中張牌の暗槓', 16], ['mc1', '么九牌の明槓', 16], ['ac1', '么九牌の暗槓', 32]];
const setTotal = () => SETS.reduce((n, [id]) => n + (q.sets[id] || 0), 0);
function countedFu() {
  let fu = 20 + SETS.reduce((n, [id, , f]) => n + (q.sets[id] || 0) * f, 0) + q.head + q.wait;
  const flat = fu === 20;
  if (q.tsumo) fu += flat && q.closed ? 0 : 2; else if (q.closed || flat) fu += 10;
  return { raw: fu, fu: Math.ceil(fu / 10) * 10 };
}

function hanfuView() {
  const c = countedFu();
  return `<div class="paperpad"><div class="field"><b>翻</b><div class="chips">${[1, 2, 3, 4, 5, 6, 8, 11, 13, 14].map((n) => `<button type="button" class="chip" data-set="q.han" data-v="${n}" aria-pressed="${q.han === n}">${{ 5: '5 満貫', 6: '6-7 跳満', 8: '8-10 倍満', 11: '11-12 三倍満', 13: rules.kazoe ? '13 数え役満' : '13- 三倍満', 14: '役満' }[n] || n}</button>`).join('')}</div></div>
  <div class="field"><b>符</b><div class="chips">${[20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110].map((n) => `<button type="button" class="chip" data-set="q.fu" data-v="${n}" aria-pressed="${!q.useCount && q.fu === n}" ${q.han >= 5 ? 'disabled' : ''}>${n}</button>`).join('')}</div></div>
  <details ${countOpen ? 'open' : ''} id="count"><summary>符を数える${q.useCount ? `（${c.fu}符で計算中）` : ''}</summary>
    <div class="field"><b>門前・鳴き</b>${seg('q.closed', [[true, '門前'], [false, '鳴き']], q.closed, '門前か鳴きか')}</div>
    <div class="fucount">${SETS.map(([id, n, f]) => `<span>${n}</span><b>${f}符</b>${stepper(`sets.${id}`, q.sets[id] || 0, 0, (q.sets[id] || 0) + 4 - setTotal(), n)}`).join('')}</div>
    <div class="field"><b>雀頭</b>${seg('q.head', [[0, '数牌など'], [2, '役牌'], ...(rules.doubleWindFu === 4 ? [[4, '連風牌']] : [])], q.head, '雀頭')}</div>
    <div class="field"><b>待ち</b>${seg('q.wait', [[0, '両面・双碰'], [2, '嵌張・辺張・単騎']], q.wait, '待ち')}</div>
    <p class="sum"><span>合計 ${c.raw}符</span><span>切り上げて${c.fu}符</span></p><p class="note">ロンで完成した刻子は明刻として数えます。</p></details></div>`;
}

const tog = (id, label, on, off) => `<button type="button" class="chip" data-act="tog" data-v="${id}" aria-pressed="${!!on}" ${off ? 'disabled' : ''}>${label}</button>`;
function condView() {
  const three = rules.players === 3;
  const h = mode === 'hand';
  const st = h ? s : q;
  const kan = hasKan();
  const winds = [[27, '東'], [28, '南'], [29, '西'], [30, '北']];
  const handPart = !h ? '' : `<div class="field"><b>場風</b>${seg('s.round', winds.slice(0, three ? 3 : 4), s.round, '場風')}</div>
    <div class="field"><b>自風</b>${seg('s.seat', winds.slice(0, three ? 3 : 4).map(([v, t]) => [v, v === 27 ? '東 (親)' : t]), s.seat, '自風')}</div>
    <div class="field"><b>ほかの役</b><div class="chips">${tog('last', s.tsumo ? '海底' : '河底', s.last, s.rinshan || s.chankan || s.first)}${s.tsumo ? tog('rinshan', '嶺上開花', s.rinshan, (!kan && !(three && s.nuki)) || s.last || s.first || s.ippatsu) : tog('chankan', '槍槓', s.chankan, s.last || !canChankan())}${s.tsumo ? tog('first', s.seat === 27 ? '天和' : '地和', s.first, s.melds.length || s.nuki || s.riichi || s.last || s.rinshan) : ''}</div></div>
    ${three ? `<div class="field"><b>抜きドラ</b>${stepper('s.nuki', s.nuki, 0, Math.min(4, s.nuki + left(30)), '抜きドラの北')}</div>` : ''}`;
  const R = (id, label, opts) => `<div class="field"><b>${label}</b>${seg(`r.${id}`, opts, rules[id], label)}</div>`;
  const yes = [[true, 'あり'], [false, 'なし']];
  return `<div class="wrap cond"><div class="twocol"><section><h2>場の条件</h2>${handPart}
    <div class="field"><b>本場</b>${stepper(`${h ? 's' : 'q'}.honba`, st.honba, 0, 20, '本場')}</div>
    <div class="field"><b>供託の立直棒</b>${stepper(`${h ? 's' : 'q'}.sticks`, st.sticks, 0, 20, '供託の立直棒')}</div></section>
    <section><h2>ルール</h2>${three ? R('sanmaTsumo', 'ツモの北家分', [['loss', 'なし'], ['split', '2人で折半'], ['plus', '各1,000点']]) : ''}
    ${h ? R('kuitan', '喰いタン', yes) : ''}${R('kiriage', '切り上げ満貫', yes)}${R('doubleWindFu', '連風牌の雀頭', [[4, '4符'], [2, '2符']])}${R('kazoe', '13翻以上', [[true, '数え役満'], [false, '三倍満']])}
    ${h ? R('doubleYakuman', 'ダブル役満', yes) + R('stackYakuman', '役満の複合', yes) : ''}${three ? R('honba3', '1本場', [[200, '200点'], [300, '300点'], [1000, '1,000点']]) : R('honba', '1本場', [[300, '300点'], [1500, '1,500点']])}
    <p class="note">ルールは点数表と共通です。大三元などの責任払い（包）は計算に入れていません。</p></section></div></div>`;
}

/** Who won and how: the two choices that change every payment, at the top in both modes. */
function agariView() {
  const o = mode === 'hand' ? 's' : 'q';
  const dealer = mode === 'hand' ? s.seat === 27 : q.dealer, { tsumo } = mode === 'hand' ? s : q;
  const opt = (t, sub) => `${t}<small>${sub}</small>`;
  return `<div class="agari"><div><b>和了した人</b>${seg(`${o}.dealer`, [[true, opt('親', '東家')], [false, opt('子', '東家以外')]], dealer, '和了した人')}</div>
  <div><b>和了り方</b>${seg(`${o}.tsumo`, [[false, opt('ロン', '人の捨て牌')], [true, opt('ツモ', '自分で引く')]], tsumo, '和了り方')}</div>${mode === 'hand' ? `<div class="extra">${riichiView()}<div class="aka"><b>赤ドラ</b><button type="button" class="chip" data-act="redkey" aria-pressed="${red}" aria-label="5を赤5にする">赤5<small>5を赤に</small></button></div></div>${doraView()}` : ''}</div>`;
}

/** Dora indicators as they lie on the table, each row with a button that sends the next tiles there. */
function doraView() {
  return `<div class="doras">${[['dora', 'ドラ表示牌'], ['ura', '裏ドラ表示牌']].filter(([v]) => v === 'dora' || s.riichi).map(([v, t]) => {
    const on = dest === v, n = s[v].length;
    const add = n >= 5 ? '' : `<button type="button" class="chip" data-act="adddora" data-v="${v}" aria-pressed="${on}" aria-label="${t}を${on ? '選び終える' : '追加'}">${n > 3 ? '＋' : on ? '選択中' : n > 2 ? '＋' : '＋ 追加'}</button>`;
    return `<div><b>${t}</b><div>${s[v].map((x, k) => face(x, `data-act="undora" data-v="${v}" data-i="${k}" aria-label="${t} ${tileLabel(x)}を外す"`)).join('')}${add}</div></div>`;
  }).join('')}</div>`;
}

function riichiView() {
  const open = s.melds.some((m) => m.type !== 'ankan');
  return `<div class="riichi"><b>立直 (リーチ)</b>${open ? '<p>鳴いているので立直はできません</p>' : `<div>${seg('s.riichi', [[0, 'なし'], [1, '立直'], [2, 'ダブル']], s.riichi, '立直')}${s.riichi ? tog('ippatsu', '一発', s.ippatsu, s.rinshan) + tog('open', 'オープン', s.open) : ''}</div>`}</div>`;
}

function render() {
  tidy();
  save('hand', s); save('hanfu', q); save('calcmode', mode); saveRules(rules);
  const slip = slipView(); // first: it also decides which girl appears
  paint(root, `<div class="mat"><div class="wrap"><div class="titleline"><h1>点数計算</h1>${seg('mode', [['hand', '手牌から'], ['hanfu', '翻と符から']], mode, '計算の方法')}${seg('r.players', [[4, '4人'], [3, '3人']], rules.players, '人数')}</div>
  ${agariView()}
  <div class="board"><div>${mode === 'hand' ? handView() : hanfuView()}</div>${slip}</div></div></div>${condView()}`);
}

const parse = (v) => (v === 'true' ? true : v === 'false' ? false : v !== '' && !Number.isNaN(Number(v)) ? Number(v) : v);
function setValue(path, v) {
  const [o, key] = path.split('.');
  if (path === 'mode') { mode = v; return; }
  // The dealer is always the east seat, so this only moves the seat wind.
  if (path === 's.dealer') { if (v !== (s.seat === 27)) { if (v) childSeat = s.seat; s.seat = v ? 27 : childSeat; } return; }
  ({ s, q, r: rules })[o][key] = v;
  if (path === 'q.fu') q.useCount = false;
  if (path === 'q.closed' || path === 'q.head' || path === 'q.wait') q.useCount = true;
  if (path === 's.tsumo') { s.rinshan = s.chankan = s.first = false; }
  if (path === 's.riichi') { riichiSet = true; if (v) s.first = false; }
}
const sanmaBad = (t) => { const k = kind(t); return k >= 1 && k <= 7; };

root.addEventListener('click', (ev) => {
  const b = ev.target.closest('button');
  if (!b) return;
  const { set, v, step, d, act, t, i } = b.dataset;
  if (set) setValue(set, parse(v));
  else if (step) {
    const [o, key] = step.split('.');
    if (o === 'sets') { q.sets = { ...q.sets, [key]: Math.max(0, (q.sets[key] || 0) + Number(d)) }; q.useCount = true; }
    else { const g = { s, q }[o]; g[key] = Math.max(0, g[key] + Number(d)); }
  } else if (act === 'put') put(Number(t));
  else if (act === 'tile') {
    if (pickWin) { const [x] = s.hand.splice(Number(i), 1, s.win); s.win = x; pickWin = false; }
    else { s.hand.splice(Number(i), 1); s.sample = false; }
  } else if (act === 'win') { s.win = null; pickWin = false; s.sample = false; }
  else if (act === 'wait') s.win = left(Number(t)) > 0 ? Number(t) : s.win;
  else if (act === 'pickwin') pickWin = !pickWin;
  else if (act === 'clear') { const old = s; s = empty({ round: s.round, seat: s.seat, tsumo: s.tsumo }); pickWin = false; dest = 'hand'; toast('手牌を空にしました', { label: '戻す', run: () => { s = old; render(); } }); }
  else if (act === 'dest') dest = v;
  else if (act === 'adddora') dest = dest === v ? 'hand' : v;
  else if (act === 'redkey') red = !red;
  else if (act === 'undora') s[v].splice(Number(i), 1);
  else if (act === 'unmeld') { s.melds.splice(Number(i), 1); }
  else if (act === 'red') {
    const m = s.melds[Number(i)], x = m.tiles[Number(t)], k = kind(x), r = 34 + (k - 4) / 9;
    if (!isRed(x) && same(everything(), r) >= redMax(r)) toast('赤5はもう使っています'); else m.tiles[Number(t)] = isRed(x) ? k : r;
  } else if (act === 'tog') { s[v] = !s[v]; if (v === 'ippatsu' || v === 'open') riichiSet = true; }
  else return;
  // Something above the pressed button may change its height: keep the button where the finger is.
  const part = b.closest('.cond') ? '.cond' : b.closest('.picker, .dest') ? '.picker' : null;
  const top = () => $(part, root)?.getBoundingClientRect().top;
  const before = part && top();
  render();
  const moved = part ? top() - before : 0;
  if (Math.abs(moved) > 1) scrollBy({ top: moved, behavior: 'instant' });
  // On a phone the tiles to choose from are below the screen: bring them up.
  if (act === 'adddora' && dest === v && $('.picker', root).getBoundingClientRect().bottom > innerHeight - 76) {
    $('.dest', root).scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
});
root.addEventListener('toggle', (ev) => { if (ev.target.classList?.contains('fudetail')) fuOpen = ev.target.open; if (ev.target.id === 'count') countOpen = ev.target.open; }, true);
render();
