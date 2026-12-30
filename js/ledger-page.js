// Score sheet page: settings, one form per game, totals, chart, export.
import { DEFAULT_LEDGER, oka, settle, tally, isBust, ranksOf, addLeftover } from './ledger.js';
import { $, $$, esc, fmt, load, save, toast, seg, stepper, paint } from './common.js';

const root = $('#ledger');
const WINDS = '東南西北';
const COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const PRESETS = {
  4: [['5-10', { start: 25000, ret: 30000, uma: [10, 5, -5, -10], round: 'gosha', tie: 'seat' }], ['10-20', { start: 25000, ret: 30000, uma: [20, 10, -10, -20], round: 'gosha', tie: 'seat' }], ['10-30', { start: 25000, ret: 30000, uma: [30, 10, -10, -30], round: 'gosha', tie: 'seat' }], ['20-30', { start: 25000, ret: 30000, uma: [30, 20, -20, -30], round: 'gosha', tie: 'seat' }],
    ['Mリーグと同じ', { start: 25000, ret: 30000, uma: [30, 10, -10, -30], round: 'none', tie: 'split' }], ['最高位戦と同じ', { start: 30000, ret: 30000, uma: [30, 10, -10, -30], round: 'none', tie: 'split', left: 'keep' }], ['天鳳の段位戦', { start: 25000, ret: 30000, uma: [20, 10, -10, -20], round: 'none', tie: 'seat' }]],
  3: [['20-0', { start: 35000, ret: 40000, uma: [20, 0, -20], round: 'gosha', tie: 'seat' }], ['30-0', { start: 35000, ret: 40000, uma: [30, 0, -30], round: 'gosha', tie: 'seat' }], ['天鳳の段位戦', { start: 35000, ret: 40000, uma: [20, 0, -20], round: 'none', tie: 'seat' }]],
};
for (const p of Object.values(PRESETS).flat()) p[1].left ??= 'top';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const newSheet = (seats = 4) => ({ id: uid(), title: '', date: today(), rules: structuredClone(DEFAULT_LEDGER[seats]), players: Array.from({ length: seats }, (_, i) => ({ id: uid() + i, name: '' })), games: [], chips: {}, adjust: {} });

function validSheet(x) {
  const num = (n) => typeof n === 'number' && Number.isFinite(n);
  const r = x?.rules;
  return !!(x && typeof x.id === 'string' && Array.isArray(x.players) && x.players.length >= 3 && x.players.length <= 8 && x.players.every((p) => typeof p?.id === 'string' && typeof p.name === 'string')
    && r && [3, 4].includes(r.seats) && num(r.start) && num(r.ret) && Array.isArray(r.uma) && r.uma.length === r.seats && r.uma.every(num) && ['none', 'gosha', 'shisha', 'floor', 'ceil'].includes(r.round) && ['seat', 'split'].includes(r.tie) && num(r.tobi) && num(r.yakitori) && num(r.chip)
    && Array.isArray(x.games) && x.games.every((g) => Array.isArray(g?.seats) && g.seats.length === r.seats && new Set(g.seats).size === r.seats && g.seats.every((id) => x.players.some((p) => p.id === id)) && Array.isArray(g.scores) && g.scores.length === r.seats && g.scores.every(num)));
}
/** A sheet from storage or a file with every field checked, or null. Everything the page draws goes through here. */
function readSheet(x) {
  const one = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const okId = (id) => typeof id === 'string' && /^[\w-]{1,40}$/.test(id);
  if (!validSheet(x) || !okId(x.id) || !x.players.every((p) => okId(p.id)) || new Set(x.players.map((p) => p.id)).size !== x.players.length) return null;
  const r = x.rules, ids = x.players.map((p) => p.id);
  const nums = (o) => Object.fromEntries(ids.filter((id) => one(o?.[id], 0)).map((id) => [id, o[id]]));
  return {
    id: x.id, title: String(x.title ?? '').slice(0, 30), date: /^\d{4}-\d\d-\d\d$/.test(x.date) ? x.date : today(),
    rules: { seats: r.seats, start: r.start, ret: r.ret, uma: [...r.uma], round: r.round, tie: r.tie, left: r.left === 'keep' ? 'keep' : 'top', tobi: Math.max(0, r.tobi), tobiZero: r.tobiZero === true, yakitori: Math.max(0, r.yakitori), chip: Math.max(0, r.chip) },
    players: x.players.map((p) => ({ id: p.id, name: p.name.slice(0, 12) })),
    games: x.games.map((g) => ({
      id: okId(g.id) ? g.id : uid(), seats: [...g.seats], scores: g.scores.map((n) => Math.round(n / 100) * 100),
      bust: Object.fromEntries(Object.entries(g.bust && typeof g.bust === 'object' ? g.bust : {}).filter(([a, b]) => g.seats.includes(a) && g.seats.includes(b))),
      yaki: Array.isArray(g.yaki) ? g.yaki.filter((id) => g.seats.includes(id)) : [],
    })),
    chips: nums(x.chips), adjust: nums(x.adjust),
  };
}
const stored = load('sheets', []);
let sheets = Array.isArray(stored) ? stored.map(readSheet).filter(Boolean) : [];
// Keep an untouched copy when something could not be read, before the next save replaces it.
if (Array.isArray(stored) && stored.length > sheets.length) { save('sheets.unread', stored); toast('読めない集計表がありました。元のデータは残してあります'); }
let cur = sheets.find((x) => x.id === load('sheet', '')) || sheets[0] || newSheet();
let view = sheets.length && cur.games.length ? 'sheet' : 'setup';
let form = null; // the game being entered or edited
let detail = null; // index of the game whose parts are shown

const name = (p) => { const i = cur.players.findIndex((x) => x.id === p.id); return p.name.trim() || `${WINDS[i] ?? i + 1}さん`; };
const nameOf = (id) => name(cur.players.find((p) => p.id === id));
const pt = (t, plus = true) => { const a = Math.abs(t) / 10; const s = a.toLocaleString('en-US', { minimumFractionDigits: cur.rules.round === 'none' || t % 10 ? 1 : 0, maximumFractionDigits: 1 }); return t < 0 ? `▲${s}` : `${plus && t > 0 ? '+' : ''}${s}`; };
// The same for HTML: the triangle comes from a wider fallback font, so it gets its own size.
const ptH = (t) => pt(t).replace('▲', '<i class="tri">▲</i>');
const cls = (t) => (t < 0 ? 'neg' : '');
let warned = false;
function store() {
  if (!sheets.some((x) => x.id === cur.id)) sheets.unshift(cur);
  const ok = save('sheets', sheets) && save('sheet', cur.id);
  if (!ok && !warned) { warned = true; toast('この端末に保存できません。書き出しで控えを残してください'); }
}

/* ---- settings ---- */
const numField = (id, label, value, unit, step = 1) => `<label class="num"><span>${label}</span><span><input id="${id}" data-num="${id}" type="text" inputmode="decimal" autocomplete="off" value="${value}" data-step-size="${step}">${unit}</span></label>`;
function setupView() {
  const r = cur.rules, n = cur.players.length, locked = cur.games.length > 0;
  const sum = r.uma.reduce((a, b) => a + b, 0);
  const ex = (r.seats === 4 ? [15000, 5000, -7000, -13000] : [15000, 0, -15000]).map((d) => r.start + d);
  const res = settle(ex, r);
  const on = PRESETS[r.seats].findIndex(([, p]) => p.start === r.start && p.ret === r.ret && p.round === r.round && p.tie === r.tie && p.left === r.left && p.uma.join() === r.uma.join());
  return `<h1>${locked ? '集計表の設定' : '集計表を作る'}</h1>
  <div class="cols setup"><div><section class="pad"><h2>人数</h2>
    <div class="field"><b>卓</b>${locked ? `<span>${r.seats}人打ち（記録があるので変えられません）</span>` : seg('seats', [[4, '4人打ち'], [3, '3人打ち']], r.seats, '卓の人数')}</div>
    <div class="field"><b>参加者</b><div class="row">${stepper('players', n, locked ? Math.max(r.seats, minPlayers()) : r.seats, 8, '参加者の人数')}<span class="note">${n > r.seats ? `半荘ごとに${n - r.seats}人が抜け番` : '全員が毎回打つ'}</span></div></div>
    <ol class="names">${cur.players.map((p, i) => `<li><label><span>${i + 1}</span><input id="name${i}" data-name="${i}" type="text" maxlength="12" autocomplete="off" placeholder="${esc(name(p))}" value="${esc(p.name)}" aria-label="${i + 1}人目の名前"></label></li>`).join('')}</ol></section>
  <section class="pad"><h2>ウマとオカ</h2>
    <div class="chips">${PRESETS[r.seats].map(([t], i) => `<button type="button" class="chip" data-act="preset" data-i="${i}" aria-pressed="${on === i}" ${locked && PRESETS[r.seats][i][1].start !== r.start ? 'disabled' : ''}>${t}</button>`).join('')}</div>
    <div class="nums">${locked ? `<div class="num"><span>配給原点</span><span class="fixed">${fmt(r.start)}点<small>記録があるので変えられません</small></span></div>` : numField('start', '配給原点', r.start, '点', 1000)}${numField('ret', '返し点', r.ret, '点', 1000)}</div>
    <div class="nums uma">${r.uma.map((u, i) => numField(`uma${i}`, `${i + 1}着のウマ`, u, '')).join('')}</div>
    ${sum ? `<p class="warn">ウマの合計が${sum > 0 ? '+' : ''}${sum}です。0にすると、全員の合計も0になります。</p>` : ''}
    <p class="okaline">オカ <b>${oka(r)}</b> <span class="note">（${fmt(r.ret)} − ${fmt(r.start)}）× ${r.seats}人。1着に付きます。</span></p>
    <div class="field"><b>端数</b>${seg('round', [['none', '0.1まで残す'], ['gosha', '五捨六入'], ['shisha', '四捨五入'], ['floor', '切り捨て'], ['ceil', '切り上げ']], r.round, '1,000点未満の端数')}</div>
    <div class="field"><b>同点</b>${seg('tie', [['seat', '起家に近い人が上'], ['split', '順位点を分ける']], r.tie, '同点のとき')}</div>
    <div class="field"><b>残った供託</b>${seg('left', [['top', '1着に足す'], ['keep', '誰にも足さない']], r.left, '終局時に残った供託')}</div></section>
  <section class="pad"><details ${r.tobi || r.yakitori || r.chip || moreOpen ? 'open' : ''} id="more"><summary>飛び賞・焼き鳥・チップ</summary>
    <div class="nums">${numField('tobi', '飛び賞', r.tobi, 'pt')}${numField('yakitori', '焼き鳥', r.yakitori, 'pt')}${numField('chip', 'チップ1枚', r.chip, 'pt')}</div>
    ${r.tobi ? `<div class="field"><b>飛びの条件</b>${seg('tobiZero', [[false, '0点は続行'], [true, '0点で飛び']], r.tobiZero, '飛びの条件')}</div>` : ''}
    <p class="note">0にすると使いません。飛び賞は飛んだ人から飛ばした人へ、焼き鳥は一度も和了していない人からほかの人へ移ります。</p></details></section></div>
  <aside><section class="pad example"><h2>この設定での精算例</h2><table><thead><tr><th>順位</th><th>持ち点</th><th>結果</th></tr></thead><tbody>${ex.map((s, i) => `<tr><td>${i + 1}着</td><td>${fmt(s)}</td><td class="${cls(res.pt[i])}">${ptH(res.pt[i])}</td></tr>`).join('')}</tbody></table>
    <p class="note">${r.round === 'none' ? '' : '端数は持ち点を1,000点単位にしてから返し点を引きます。ずれた分は1着に入ります。'}全員の合計は${sum ? ptH(sum * 10) : 0}になります。</p></section>
  <button type="button" class="btn main wide" data-act="start">${locked ? '集計表に戻る' : 'この設定で始める'}</button>${!locked && sheets.length ? '<button type="button" class="btn wide" data-act="list">保存した集計表を見る</button>' : ''}</aside></div>`;
}
let moreOpen = false;
const usedIds = () => new Set(cur.games.flatMap((g) => g.seats));
const minPlayers = () => { const u = usedIds(); let last = 0; cur.players.forEach((p, i) => { if (u.has(p.id) || cur.chips[p.id] || cur.adjust[p.id]) last = i + 1; }); return last; };

/* ---- one game ---- */
function openForm(i = null) {
  const r = cur.rules;
  if (i !== null) {
    const g = cur.games[i];
    form = { index: i, seats: [...g.seats], text: g.scores.map((s) => String(s / 100)), bust: { ...g.bust }, yaki: [...(g.yaki || [])] };
  } else form = { index: null, seats: nextSeats(), text: Array(r.seats).fill(''), bust: {}, yaki: [] };
  render();
  $('#game')?.scrollIntoView({ block: 'start' });
  if (i === null) $('#score0')?.focus({ preventScroll: true });
}
// With people sitting out: those who have rested longest come in for those who have played longest in a row.
function nextSeats() {
  const n = cur.rules.seats, last = cur.games.at(-1), ids = cur.players.map((p) => p.id);
  if (!last) return ids.slice(0, n);
  const streak = (id) => { let c = 0; for (let k = cur.games.length - 1; k >= 0; k--) { const inn = cur.games[k].seats.includes(id); if (c === 0) c = inn ? 1 : -1; else if (inn === c > 0) c += Math.sign(c); else break; } return c; };
  const rest = ids.filter((id) => !last.seats.includes(id)).sort((a, b) => streak(a) - streak(b)).slice(0, n);
  const seats = [...last.seats];
  const out = [...last.seats].sort((a, b) => streak(b) - streak(a) || ids.indexOf(a) - ids.indexOf(b)).slice(0, rest.length);
  out.forEach((id, k) => { seats[seats.indexOf(id)] = rest[k]; });
  return seats;
}
const toScore = (t) => { const x = t.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 65248)).replace(/[−ー－▲]/g, '-').replace(/[,\s]/g, ''); if (!/^-?\d{1,6}$/.test(x)) return null;
  const n = Number(x);
  if (Math.abs(n) < 5000) return n * 100;
  return n % 100 ? null : n; // typed with the last two zeros
};
function formState() {
  const r = cur.rules, want = r.start * r.seats;
  const vals = form.text.map(toScore);
  const bad = form.text.some((t, i) => t.trim() && vals[i] === null);
  const blank = vals.map((x, i) => (x === null ? i : -1)).filter((i) => i >= 0);
  let auto = null;
  if (!bad && blank.length === 1) { auto = blank[0]; vals[auto] = want - vals.reduce((a, b) => a + (b ?? 0), 0); }
  const full = !bad && vals.every((x) => x !== null);
  const diff = full ? want - vals.reduce((a, b) => a + b, 0) : null;
  const seat = (id) => form.seats.indexOf(id);
  const fits = full && (diff === 0 || (r.left === 'keep' && auto === null && diff > 0 && diff % 1000 === 0));
  // Who gets each bust bonus: the chosen player if seated and not bust, otherwise first place.
  const bust = {};
  if (full) vals.forEach((x, i) => {
    if (!isBust(x, r)) return;
    const j = seat(form.bust[form.seats[i]]);
    bust[i] = j >= 0 && !isBust(vals[j], r) ? j : ranksOf(vals, 'seat').order[0];
  });
  const res = fits ? settle(vals, r, { bust, yaki: form.yaki.map(seat).filter((i) => i >= 0) }) : null;
  return { vals, bad, auto, full, diff, res, bust };
}
function formMessage(f) {
  if (f.bad) return '点数は100点単位の数字で入れてください。25,000点なら250です。';
  if (!f.full) return `${cur.rules.seats - 1}人分を入れると、残りの1人は自動で入ります。`;
  if (f.diff && f.res) return `合計 ${fmt(cur.rules.start * cur.rules.seats - f.diff)}点。残った供託${fmt(f.diff)}点は誰にも足しません。`;
  if (f.diff > 0) return `合計が${fmt(f.diff)}点足りません。${f.diff % 1000 === 0 && f.diff <= 20000 && cur.rules.left === 'top' ? '<button type="button" class="btn" data-act="sticks">残った供託として1着に足す</button>' : ''}`;
  if (f.diff < 0) return `合計が${fmt(-f.diff)}点多くなっています。`;
  return `合計 ${fmt(cur.rules.start * cur.rules.seats)}点で合っています。`;
}
function formView() {
  const r = cur.rules, f = formState();
  const free = cur.players.length > r.seats;
  const busted = f.full ? f.vals.map((s, i) => (isBust(s, r) ? i : -1)).filter((i) => i >= 0) : [];
  return `<section class="pad game" id="game"><h2>${form.index === null ? `${cur.games.length + 1}回戦を記録` : `${form.index + 1}回戦を直す`}</h2>
  <p class="note">起家から順に並べます。点数は下2桁の00を除いて入れます。</p>
  <ul class="seats">${form.seats.map((id, i) => `<li><span class="wind">${WINDS[i]}</span><select id="seat${i}" data-seat="${i}" aria-label="${WINDS[i]}家の人">${cur.players.map((p) => `<option value="${esc(p.id)}" ${p.id === id ? 'selected' : ''}>${esc(name(p))}</option>`).join('')}</select>
    <button type="button" class="sign" data-act="sign" data-i="${i}" aria-label="${esc(nameOf(id))}の点数の正負を変える">±</button><span class="score"><input id="score${i}" data-score="${i}" type="text" inputmode="numeric" autocomplete="off" aria-label="${esc(nameOf(id))}の点数（100点単位）" value="${esc(form.text[i])}" placeholder="${f.auto === i ? f.vals[i] / 100 : ''}"><i>00</i></span><output id="out${i}" class="${f.res ? cls(f.res.pt[i]) : ''}">${f.res ? `<small>${f.res.ranks[i]}着</small> ${ptH(f.res.pt[i])}` : ''}</output></li>`).join('')}</ul>
  <p class="msg" id="formmsg" role="status">${formMessage(f)}</p>
  <div id="extras">${extrasView(f, busted)}</div>
  ${free ? `<p class="note" id="resting">抜け番 ${cur.players.filter((p) => !form.seats.includes(p.id)).map((p) => esc(name(p))).join('、')}</p>` : ''}
  <div class="row end">${form.index !== null ? '<button type="button" class="btn danger" data-act="delgame">削除</button>' : ''}<button type="button" class="btn" data-act="cancel">やめる</button><button type="button" class="btn main" data-act="savegame" id="savegame" ${f.res ? '' : 'disabled'}>${form.index === null ? '記録する' : '直す'}</button></div></section>`;
}
function extrasView(f, busted) {
  const r = cur.rules; let h = '';
  if (r.tobi && busted.length) {
    h += busted.map((i) => `<div class="field"><b>${esc(nameOf(form.seats[i]))}を飛ばした人</b><select id="bust${i}" data-bust="${esc(form.seats[i])}">${form.seats.map((id, j) => (busted.includes(j) ? '' : `<option value="${esc(id)}" ${f.bust[i] === j ? 'selected' : ''}>${esc(nameOf(id))}</option>`)).join('')}</select></div>`).join('');
  }
  if (r.yakitori) h += `<div class="field"><b>焼き鳥の人</b><div class="chips">${form.seats.map((id) => `<button type="button" class="chip" data-act="yaki" data-v="${esc(id)}" aria-pressed="${form.yaki.includes(id)}">${esc(nameOf(id))}</button>`).join('')}</div></div>`;
  return h;
}
// While typing only the results change, so the caret and the phone keyboard stay.
function refreshForm() {
  const f = formState();
  form.seats.forEach((_, i) => {
    const o = $(`#out${i}`);
    o.className = f.res ? cls(f.res.pt[i]) : '';
    o.innerHTML = f.res ? `<small>${f.res.ranks[i]}着</small> ${ptH(f.res.pt[i])}` : '';
    $(`#score${i}`).placeholder = f.auto === i ? f.vals[i] / 100 : '';
  });
  $('#formmsg').innerHTML = formMessage(f);
  $('#extras').innerHTML = extrasView(f, f.full ? f.vals.map((s, i) => (isBust(s, cur.rules) ? i : -1)).filter((i) => i >= 0) : []);
  $('#savegame').disabled = !f.res;
}

/* ---- the sheet ---- */
function sheetView() {
  const r = cur.rules, t = tally(cur);
  const uma = r.uma.map((u) => (u > 0 ? `+${u}` : u < 0 ? `▲${-u}` : '0')).join(' / ');
  const col = (f) => t.rows.map(f).join('');
  const chipSum = cur.players.reduce((a, p) => a + (cur.chips[p.id] || 0), 0);
  const adjSum = cur.players.reduce((a, p) => a + (cur.adjust[p.id] || 0), 0);
  const chart = t.games.length > 1;
  return `<div class="titleline"><h1><input id="title" class="title" type="text" maxlength="30" autocomplete="off" aria-label="集計表の名前" placeholder="麻雀成績表" value="${esc(cur.title)}"></h1><input id="date" type="date" value="${esc(cur.date)}" aria-label="日付"></div>
  <p class="ruleline"><span>${r.seats}人打ち</span><span>${fmt(r.start)}点持ち ${fmt(r.ret)}点返し</span><span>ウマ ${uma}</span><span>オカ ${oka(r)}</span><button type="button" class="link" data-act="setup">設定を変える</button></p>
  <div class="ledgerwrap"><div class="scroll"><table class="ledger" style="--n:${cur.players.length}"><thead><tr><th scope="col">回</th>${col((x) => `<th scope="col">${esc(name(x))}</th>`)}</tr>
    <tr class="total"><th scope="row">合計</th>${col((x) => `<td><b class="${cls(x.total)}">${ptH(x.total)}</b><small>${x.place ? `${x.place}位` : '　'}</small></td>`)}</tr></thead>
  <tbody>${t.games.map((g, i) => `<tr><th scope="row"><button type="button" data-act="edit" data-i="${i}" aria-label="${i + 1}回戦を直す">${i + 1}</button></th>${cur.players.map((p) => { const s = g.seats.indexOf(p.id); return s < 0 ? '<td class="rest">抜け</td>' : `<td class="${g.ranks[s] === 1 ? 'first' : ''}"><button type="button" data-act="detail" data-i="${i}" aria-expanded="${detail === i}"><b class="${cls(g.pt[s])}">${ptH(g.pt[s])}</b><small>${fmt(g.scores[s])}</small></button></td>`; }).join('')}</tr>${detail === i ? `<tr class="parts"><td colspan="${cur.players.length + 1}">${partsView(g)}</td></tr>` : ''}`).join('') || `<tr class="blank"><th>1</th><td colspan="${cur.players.length}">まだ記録がありません</td></tr>`}
  ${r.chip ? inputRow('チップ', 'chips', '枚') : ''}${inputRow('その他', 'adjust', 'pt')}</tbody></table></div></div>
  ${r.chip && chipSum ? `<p class="warn">チップの合計が${chipSum > 0 ? '+' : '▲'}${Math.abs(chipSum)}枚です。増減の合計は0枚になります。</p>` : ''}
  <p class="note">回の数字を押すと直せます。点を押すと素点とウマ・オカの内訳が出ます。「その他」は罰符などの増減をポイントで入れる欄です。${adjSum ? `いまの合計は${ptH(Math.round(adjSum * 10))}です。` : ''}</p>
  ${form ? formView() : `<button type="button" class="btn main wide" data-act="add">${cur.games.length + 1}回戦を記録する</button>`}
  ${chart ? `<section class="chartsec"><h2>合計の推移</h2><div class="chart" id="chart"></div></section>` : ''}
  ${t.games.length ? statsView(t) : ''}
  <div class="row tools"><button type="button" class="btn" data-act="copy">結果の文をコピー</button><button type="button" class="btn" data-act="csv">CSVに書き出す</button><button type="button" class="btn" data-act="print">印刷する</button><button type="button" class="btn" data-act="list">ほかの集計表</button></div>`;
}
const inputRow = (label, key, unit) => `<tr class="inp"><th scope="row">${label}<small>${unit}</small></th>${cur.players.map((p, i) => `<td><input id="${key}${i}" data-cell="${key}" data-id="${esc(p.id)}" type="text" inputmode="text" autocomplete="off" value="${esc(cur[key][p.id] || '')}" placeholder="0" aria-label="${esc(name(p))}の${label}（${unit}）"></td>`).join('')}</tr>`;
function partsView(g) {
  const show = [['base', '素点'], ['rank', 'ウマ・オカ'], ...(g.parts.some((p) => p.tobi) ? [['tobi', '飛び賞']] : []), ...(g.parts.some((p) => p.yaki) ? [['yaki', '焼き鳥']] : [])];
  return `<div class="partgrid">${g.seats.map((id, i) => `<div><b>${WINDS[i]} ${esc(nameOf(id))}</b>${show.map(([k, n]) => `<span>${n} <i class="${cls(g.parts[i][k])}">${ptH(g.parts[i][k])}</i></span>`).join('')}</div>`).join('')}</div>`;
}
function statsView(t) {
  const r = cur.rules;
  return `<section><h2>順位の内訳</h2><div class="scroll"><table class="stats"><thead><tr><th></th>${r.uma.map((_, i) => `<th>${i + 1}着</th>`).join('')}<th>平均着順</th><th>最高点</th><th>飛び</th></tr></thead><tbody>${[...t.rows].filter((x) => x.games).sort((a, b) => a.avg - b.avg).map((x) => `<tr><th scope="row">${esc(name(x))}</th>${x.places.map((n) => `<td>${n}</td>`).join('')}<td><b>${x.avg.toFixed(2)}</b></td><td>${fmt(x.best)}</td><td>${x.busts}</td></tr>`).join('')}</tbody></table></div></section>`;
}
function listView() {
  return `<div class="titleline"><h1>保存した集計表</h1><button type="button" class="btn main" data-act="new">新しく作る</button></div>
  ${sheets.length ? `<ul class="sheets">${sheets.map((x) => { const keep = cur; cur = x; const top = tally(x).rows.sort((a, b) => b.total - a.total)[0]; const h = `<li><button type="button" class="open" data-act="open" data-v="${esc(x.id)}"><b>${esc(x.title || '麻雀成績表')}</b><span>${esc(x.date)}　${x.rules.seats}人打ち　${x.games.length}回</span><span>${x.games.length ? `1位 ${esc(name(top))} ${ptH(top.total)}` : '記録なし'}</span></button><button type="button" class="btn danger" data-act="delsheet" data-v="${esc(x.id)}" aria-label="${esc(x.title || '麻雀成績表')} ${esc(x.date)}を削除">削除</button></li>`; cur = keep; return h; }).join('')}</ul>` : '<p>保存した集計表はありません。</p>'}
  <div class="row tools"><button type="button" class="btn" data-act="backup" ${sheets.length ? '' : 'disabled'}>控えを書き出す</button><label class="btn filebtn">控えを読み込む<input id="restore" type="file" accept="application/json,.json" class="sr"></label></div>
  <p class="note">記録はこの端末のブラウザにだけあります。機種変更やブラウザのデータ削除の前に、控えを書き出してください。</p>`;
}

/* ---- chart: running totals ---- */
function drawChart() {
  const box = $('#chart');
  if (!box) return;
  const t = tally(cur), rows = t.rows.filter((x) => x.games), n = t.games.length;
  const W = box.clientWidth, H = Math.max(230, 60 + rows.length * 26), L = 44, R = Math.min(130, W * 0.3), T0 = 12, B = 28;
  const all = rows.flatMap((x) => x.run).map((v) => v / 10);
  const span = Math.max(20, Math.max(...all, 0) - Math.min(...all, 0));
  const step = [10, 20, 50, 100, 200, 500, 1000, 2000].find((s) => span / s <= 5) || 5000;
  const lo = Math.floor(Math.min(...all, 0) / step) * step, hi = Math.ceil(Math.max(...all, 0) / step) * step || step;
  const x = (i) => L + ((W - L - R) * i) / n, y = (v) => T0 + ((H - T0 - B) * (hi - v)) / (hi - lo || 1);
  let g = '';
  for (let v = lo; v <= hi; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${v === 0 ? '#53645d' : '#dbe8e2'}"/><text x="${L - 7}" y="${y(v) + 4}" text-anchor="end">${v < 0 ? `▲${-v}` : v}</text>`;
  const every = Math.ceil(n / Math.max(3, Math.floor((W - L - R) / 34)));
  for (let i = every; i <= n; i += every) g += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${i}回</text>`;
  const ends = rows.map((r) => ({ r, c: COLORS[cur.players.findIndex((p) => p.id === r.id)], y: y(r.run[n] / 10) })).sort((a, b) => a.y - b.y);
  let last = -99;
  ends.forEach((e) => { e.ly = Math.max(e.y, last + 18, T0 + 4); last = e.ly; });
  let floor = H - B + 6;
  for (let i = ends.length - 1; i >= 0; i--) { ends[i].ly = Math.min(ends[i].ly, floor); floor = ends[i].ly - 18; }
  ends.forEach((e) => {
    g += `<polyline points="${e.r.run.map((v, i) => `${x(i).toFixed(1)},${y(v / 10).toFixed(1)}`).join(' ')}" fill="none" stroke="${e.c}" stroke-width="2" stroke-linejoin="round"/><circle cx="${x(n)}" cy="${e.y}" r="4.5" fill="${e.c}" stroke="#fff" stroke-width="2"/><path d="M${x(n) + 7} ${e.y}L${x(n) + 17} ${e.ly}" stroke="${e.c}" fill="none"/><text class="nm" x="${x(n) + 21}" y="${e.ly + 5}">${esc(name(e.r)).slice(0, 40)}</text>`;
  });
  box.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="回戦ごとの合計の推移。数値は上の表にあります。">${g}<line id="hair" y1="${T0}" y2="${H - B}" stroke="#17241f" stroke-dasharray="3 3" visibility="hidden"/></svg><div class="tip" hidden></div>`;
  const tip = $('.tip', box), hair = $('#hair', box);
  box.onpointermove = box.onpointerdown = (ev) => {
    const px = ev.clientX - box.getBoundingClientRect().left;
    const i = Math.max(0, Math.min(n, Math.round(((px - L) / (W - L - R)) * n)));
    hair.setAttribute('x1', x(i)); hair.setAttribute('x2', x(i)); hair.setAttribute('visibility', 'visible');
    tip.hidden = false;
    tip.innerHTML = `<b>${i ? `${i}回戦まで` : '開始'}</b>${[...rows].sort((a, b) => b.run[i] - a.run[i]).map((r) => `<span><i style="background:${COLORS[cur.players.findIndex((p) => p.id === r.id)]}"></i>${esc(name(r))} ${ptH(r.run[i])}</span>`).join('')}`;
    tip.style.left = `${Math.max(0, Math.min(W - tip.offsetWidth, x(i) > W / 2 ? x(i) - tip.offsetWidth - 10 : x(i) + 10))}px`;
  };
  box.onpointerleave = () => { tip.hidden = true; hair.setAttribute('visibility', 'hidden'); };
}
new ResizeObserver(() => drawChart()).observe(root);

function render() {
  paint(root, view === 'setup' ? setupView() : view === 'list' ? listView() : sheetView());
  if (view === 'sheet') drawChart();
}

/* ---- output ---- */
function resultText() {
  const t = tally(cur);
  return [`${cur.title || '麻雀成績表'} ${cur.date} ${cur.games.length}回`, ...t.rows.filter((x) => x.place).sort((a, b) => b.total - a.total).map((x) => `${x.place}位 ${name(x)} ${pt(x.total)}`), '', ...t.games.map((g, i) => `${i + 1}回 ${ranksOf(g.scores, 'seat').order.map((s) => `${nameOf(g.seats[s])} ${pt(g.pt[s])}`).join('、')}`)].join('\n').trim();
}
const cell = (v) => { let s = String(v); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function csvText() {
  const t = tally(cur);
  const rows = [['回', ...cur.players.map(name), ...cur.players.map((p) => `${name(p)} 持ち点`)],
    ...t.games.map((g, i) => [i + 1, ...cur.players.map((p) => { const s = g.seats.indexOf(p.id); return s < 0 ? '' : g.pt[s] / 10; }), ...cur.players.map((p) => { const s = g.seats.indexOf(p.id); return s < 0 ? '' : g.scores[s]; })]),
    ...(cur.rules.chip ? [['チップ', ...t.rows.map((x) => x.chip / 10)]] : []), ['その他', ...t.rows.map((x) => x.adjust / 10)], ['合計', ...t.rows.map((x) => x.total / 10)]];
  return `\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
function download(fileName, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = fileName;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('結果をコピーしました'); } catch {
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    document.body.append(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove();
    toast(ok ? '結果をコピーしました' : 'コピーできませんでした');
  }
}

/* ---- events ---- */
const undoable = (text, back) => toast(text, { label: '戻す', run: () => { back(); form = null; detail = null; view = 'sheet'; store(); render(); } });
const ACTS = {
  preset: (d) => { Object.assign(cur.rules, structuredClone(PRESETS[cur.rules.seats][d.i][1])); if (sheets.includes(cur)) store(); },
  start: () => { store(); view = 'sheet'; if (!cur.games.length) { openForm(); return true; } },
  setup: () => { view = 'setup'; form = null; },
  list: () => { view = 'list'; form = null; },
  new: () => { cur = newSheet(cur.rules.seats); view = 'setup'; form = null; detail = null; },
  open: (d) => { cur = sheets.find((x) => x.id === d.v); save('sheet', cur.id); view = 'sheet'; detail = null; },
  delsheet: (d) => { const i = sheets.findIndex((x) => x.id === d.v), x = sheets[i], was = cur; sheets.splice(i, 1); save('sheets', sheets); if (cur === x) cur = sheets[0] || newSheet(); toast('集計表を削除しました', { label: '戻す', run: () => { sheets.splice(i, 0, x); if (was === x) cur = x; form = null; detail = null; view = 'list'; save('sheets', sheets); render(); } }); },
  add: () => { openForm(); return true; },
  edit: (d) => { openForm(Number(d.i)); return true; },
  detail: (d) => { detail = detail === Number(d.i) ? null : Number(d.i); },
  cancel: () => { form = null; },
  sign: (d) => { const i = Number(d.i), t = form.text[i].trim(); form.text[i] = /^[-−－▲]/.test(t) ? t.slice(1) : `-${t}`; const el = $(`#score${i}`); el.value = form.text[i]; el.focus(); refreshForm(); return true; },
  sticks: () => { const f = formState(); form.text = addLeftover(f.vals, f.diff, cur.rules.tie).map((x) => String(x / 100)); },
  yaki: (d) => { form.yaki = form.yaki.includes(d.v) ? form.yaki.filter((x) => x !== d.v) : [...form.yaki, d.v]; },
  savegame: () => {
    const f = formState();
    if (!f.res) return;
    const g = { id: form.index === null ? uid() : cur.games[form.index].id, seats: form.seats, scores: f.vals, bust: Object.fromEntries(Object.entries(f.bust).map(([a, b]) => [form.seats[a], form.seats[b]])), yaki: form.yaki.filter((x) => form.seats.includes(x)) };
    if (form.index === null) cur.games.push(g); else cur.games[form.index] = g;
    form = null; detail = null; store(); render(); $('.ledgerwrap').scrollIntoView({ block: 'nearest' }); return true;
  },
  delgame: () => { const i = form.index, [g] = cur.games.splice(i, 1), sheet = cur; form = null; detail = null; store(); undoable(`${i + 1}回戦を削除しました`, () => { sheet.games.splice(i, 0, g); cur = sheet; }); },
  copy: () => { copy(resultText()); return true; },
  csv: () => { download(`麻雀成績表_${cur.date}.csv`, csvText(), 'text/csv'); return true; },
  print: () => { window.print(); return true; },
  backup: () => { download(`点箱_控え_${today()}.json`, JSON.stringify({ app: 'tenbako', version: 1, sheets }, null, 1), 'application/json'); return true; },
};
root.addEventListener('click', (ev) => {
  const b = ev.target.closest('button');
  if (!b) return;
  const { act, set, v, step, d } = b.dataset;
  if (act) { if (ACTS[act](b.dataset)) return; }
  else if (set === 'seats') {
    const n = Number(v);
    cur.rules = structuredClone(DEFAULT_LEDGER[n]);
    while (cur.players.length < n) cur.players.push({ id: uid() + cur.players.length, name: '' });
    while (cur.players.length > n && !cur.players.at(-1).name) cur.players.pop();
  } else if (set) { cur.rules[set] = v === 'true' ? true : v === 'false' ? false : v; if (sheets.includes(cur)) store(); }
  else if (step) {
    const n = cur.players.length + Number(d);
    if (n > cur.players.length) cur.players.push({ id: uid() + n, name: '' }); else cur.players.pop();
    if (sheets.includes(cur)) store();
  } else return;
  render();
});
const toNum = (t) => { const x = t.replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 65248)).replace(/[−ー－▲]/g, '-').replace(/[,\s+＋]/g, ''); return x !== '' && Number.isFinite(Number(x)) ? Number(x) : null; };
root.addEventListener('input', (ev) => {
  const el = ev.target, { name: ni, score } = el.dataset;
  if (ni !== undefined) { cur.players[ni].name = el.value; if (sheets.includes(cur)) store(); }
  else if (score !== undefined) { form.text[score] = el.value; refreshForm(); }
  else if (el.id === 'title') { cur.title = el.value; store(); }
});
root.addEventListener('change', async (ev) => {
  const el = ev.target, { num, seat, bust, cell: key, id } = el.dataset;
  if (el.id === 'date') { if (el.value) { cur.date = el.value; store(); } return; }
  if (el.id === 'restore') { await restore(el.files[0]); render(); return; }
  if (num) {
    let x = toNum(el.value);
    if (x !== null && (num === 'start' || num === 'ret')) x = x >= 100 && x <= 200000 ? Math.round(x / 100) * 100 : null;
    else if (x !== null && Math.abs(x) <= 1000) x = Math.round(x * 10) / 10; else x = null;
    if (x !== null && ['tobi', 'yakitori', 'chip'].includes(num) && x < 0) x = null;
    if (x === null) toast('数字を確かめてください');
    else if (num.startsWith('uma')) cur.rules.uma[Number(num.slice(3))] = x; else cur.rules[num] = x;
    if (sheets.includes(cur)) store();
  } else if (el.dataset.score !== undefined) {
    const x = toScore(el.value);
    if (x !== null) { form.text[el.dataset.score] = String(x / 100); el.value = String(x / 100); }
    return;
  } else if (seat !== undefined) {
    const i = Number(seat), j = form.seats.indexOf(el.value);
    if (j >= 0) form.seats[j] = form.seats[i];
    form.seats[i] = el.value;
  } else if (bust) form.bust[bust] = el.value;
  else if (key) {
    const x = el.value.trim() ? toNum(el.value) : 0;
    if (x === null || Math.abs(x) > 100000) toast('数字を確かめてください'); else { cur[key][id] = key === 'chips' ? Math.round(x) : Math.round(x * 10) / 10; store(); }
  } else return;
  // Wait until the browser has moved focus, so that the next field keeps it. While a button is held down,
  // wait for its click too: replacing the button now would lose the press.
  if (held) later = true; else setTimeout(render);
});
let held = false, later = false;
addEventListener('pointerdown', () => { held = true; }, true);
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { held = false; if (later) { later = false; setTimeout(render, 60); } }, true);
root.addEventListener('focusin', (ev) => { if (ev.target.matches('[data-num], [data-cell], [data-score]')) ev.target.select?.(); });
root.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Enter' || ev.isComposing || ev.target.dataset.score === undefined) return;
  ev.preventDefault();
  const next = $$('[data-score]', root)[Number(ev.target.dataset.score) + 1];
  const f = formState();
  if (next && !f.res) next.focus(); else $('#savegame').focus();
});
root.addEventListener('toggle', (ev) => { if (ev.target.id === 'more') moreOpen = ev.target.open; }, true);
async function restore(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const good = (Array.isArray(data.sheets) ? data.sheets : []).map(readSheet).filter(Boolean);
    form = null; detail = null;
    if (!good.length) throw new Error('empty');
    const ids = new Set(good.map((x) => x.id));
    const same = sheets.filter((x) => ids.has(x.id)).length;
    const before = sheets;
    sheets = [...good, ...sheets.filter((x) => !ids.has(x.id))];
    if (ids.has(cur.id)) cur = sheets.find((x) => x.id === cur.id);
    save('sheets', sheets);
    toast(`${good.length}件を読み込みました${same ? `（${same}件は上書き）` : ''}`, { label: '戻す', run: () => { sheets = before; cur = sheets.find((x) => x.id === cur.id) || sheets[0] || newSheet(); save('sheets', sheets); render(); } });
  } catch { toast('読み込めませんでした。点箱で書き出した控えを選んでください'); }
}
render();
