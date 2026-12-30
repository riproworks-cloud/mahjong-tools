// Score sheet page: settings, one form per game, totals, chart, export.
import { DEFAULT_LEDGER, oka, settle, tally, careers, isBust, ranksOf, addLeftover } from './ledger.js';
import { newSheet, readSheet, uid, today } from './sheets.js';
import { canShare, okKey, newKey, connect, publish, erase } from './sync.js';
import { qrSVG } from './qr.js';
import { $, $$, esc, fmt, load, save, toast, seg, stepper, paint } from './common.js';

const root = $('#ledger');
const WINDS = '東南西北';
const COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const colorOf = (id) => COLORS[cur.players.findIndex((p) => p.id === id)] || '#53645d';
const PRESETS = {
  4: [['5-10', { start: 25000, ret: 30000, uma: [10, 5, -5, -10], round: 'gosha', tie: 'seat' }], ['10-20', { start: 25000, ret: 30000, uma: [20, 10, -10, -20], round: 'gosha', tie: 'seat' }], ['10-30', { start: 25000, ret: 30000, uma: [30, 10, -10, -30], round: 'gosha', tie: 'seat' }], ['20-30', { start: 25000, ret: 30000, uma: [30, 20, -20, -30], round: 'gosha', tie: 'seat' }],
    ['Mリーグと同じ', { start: 25000, ret: 30000, uma: [30, 10, -10, -30], round: 'none', tie: 'split' }], ['最高位戦と同じ', { start: 30000, ret: 30000, uma: [30, 10, -10, -30], round: 'none', tie: 'split', left: 'keep' }], ['天鳳の段位戦', { start: 25000, ret: 30000, uma: [20, 10, -10, -20], round: 'none', tie: 'seat' }]],
  3: [['20-0', { start: 35000, ret: 40000, uma: [20, 0, -20], round: 'gosha', tie: 'seat' }], ['30-0', { start: 35000, ret: 40000, uma: [30, 0, -30], round: 'gosha', tie: 'seat' }], ['天鳳の段位戦', { start: 35000, ret: 40000, uma: [20, 0, -20], round: 'none', tie: 'seat' }]],
};
for (const p of Object.values(PRESETS).flat()) p[1].left ??= 'top';
/* ---- score books: one on this device, and any number of shared ones ---- */
// A book is stored in one piece, so that its content and `base` (what the server had) always belong together.
const readBook = (key) => {
  const v = load(`book.${key}`, null);
  const list = Array.isArray(v?.sheets) ? v.sheets : [];
  const good = list.map(readSheet).filter(Boolean);
  if (list.length > good.length) { save(`book.${key}.unread`, v); toast('読めない集計表がありました。元のデータは残してあります'); }
  return { key, name: String(v?.name ?? '').slice(0, 30), sheets: good, base: v?.base && typeof v.base === 'object' ? v.base : {}, gone: Array.isArray(v?.gone) ? v.gone : [] };
};
if (load('book.local', null) === null) { // the first version kept a plain list
  const old = load('sheets', []);
  save('book.local', { name: '', sheets: Array.isArray(old) ? old.map((x, i) => ({ ...x, at: x?.at || old.length - i })) : [] });
}
const keyInUrl = () => { const k = new URLSearchParams(location.hash.slice(1)).get('b'); return canShare && okKey(k) ? k : null; };
let bookKeys = (load('books', []) || []).filter?.(okKey) || [];
let book = readBook('local'), link = null, status = '';
let cur, view;
const shared = () => book.key !== 'local';
function keepBook() { return save(`book.${book.key}`, { name: book.name, sheets: book.sheets, base: book.base, gone: book.gone }); }
/** Make a book the current one and, when shared, connect it. */
function openBook(key) {
  link?.stop(); link = null; status = '';
  if (key !== 'local' && !bookKeys.includes(key)) { bookKeys.push(key); save('books', bookKeys); }
  book = readBook(key);
  save('book', key); save('sheet', load('sheet', ''));
  history.replaceState(null, '', key === 'local' ? location.pathname + location.search : `#b=${key}`);
  form = null; detail = null;
  pickSheet();
  if (key === 'local') return;
  if (!book.sheets.length && !Object.keys(book.base).length) view = 'loading';
  link = connect(book, {
    change: (theirs) => {
      keepBook();
      if (!theirs) { if (view === 'loading') { pickSheet(); render(); } else showStatus(); return; }
      const mine = book.sheets.find((x) => x.id === cur.id);
      if (view === 'loading') pickSheet();
      else if (mine) cur = mine;
      else if (inBook) { form = null; detail = null; pickSheet(); toast('ほかの人がこの集計表を削除しました'); }
      if (form && ((form.id && !cur.games.some((g) => g.id === form.id)) || form.seats.some((id) => !cur.players.some((q) => q.id === id)))) { form = null; toast('入力中の回がほかの人に変更されました'); }
      if (detail !== null && detail >= cur.games.length) detail = null;
      softRender();
    },
    status: (t) => { status = t; if (t === 'offline' && view === 'loading') render(); else showStatus(); },
    gone: (existed) => {
      const was = book; link = null;
      dropBook(was.key);
      if (existed && was.sheets.length) { // the sharing was ended: everybody keeps a copy
        const mineOnly = readBook('local');
        const ids = new Set(was.sheets.map((x) => x.id));
        save('book.local', { name: '', sheets: [...was.sheets, ...mineOnly.sheets.filter((x) => !ids.has(x.id))] });
      }
      openBook('local'); view = existed ? 'list' : view; render();
      toast(existed ? '共有が終わりました。記録はこの端末に残しました' : '共有された記録が見つかりません。リンクを確かめてください');
    },
  });
}
function dropBook(key) {
  bookKeys = bookKeys.filter((k) => k !== key); save('books', bookKeys);
  try { localStorage.removeItem(`tenbako.book.${key}`); } catch { /* storage is off */ }
}
let inBook = false; // whether `cur` has been saved in the book, or is still being set up
function pickSheet() {
  cur = book.sheets.find((x) => x.id === load('sheet', '')) || book.sheets[0] || newSheet();
  inBook = book.sheets.includes(cur);
  view = inBook ? 'sheet' : 'setup';
}
let form = null; // { id: of an old game or null, ... } the game being entered or edited
let detail = null; // index of the game whose parts are shown

const name = (p) => { const i = cur.players.findIndex((x) => x.id === p.id); return p.name.trim() || `${WINDS[i] ?? i + 1}さん`; };
const nameOf = (id) => name(cur.players.find((p) => p.id === id) || { id, name: '？' });
const pt = (t, plus = true) => { const a = Math.abs(t) / 10; const s = a.toLocaleString('en-US', { minimumFractionDigits: cur.rules.round === 'none' || t % 10 ? 1 : 0, maximumFractionDigits: 1 }); return t < 0 ? `▲${s}` : `${plus && t > 0 ? '+' : ''}${s}`; };
// The same for HTML: the triangle comes from a wider fallback font, so it gets its own size.
const ptH = (t) => pt(t).replace('▲', '<i class="tri">▲</i>');
const cls = (t) => (t < 0 ? 'neg' : '');
let warned = false;
function store() {
  if (!book.sheets.some((x) => x.id === cur.id)) book.sheets.unshift(cur);
  inBook = true;
  const ok = keepBook() && save('sheet', cur.id);
  link?.push();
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
  <button type="button" class="btn main wide" data-act="start">${locked ? '集計表に戻る' : 'この設定で始める'}</button>${!locked && (book.sheets.length || bookKeys.length) ? '<button type="button" class="btn wide" data-act="list">過去の記録を見る</button>' : ''}</aside></div>`;
}
let moreOpen = false;
const usedIds = () => new Set(cur.games.flatMap((g) => g.seats));
const minPlayers = () => { const u = usedIds(); let last = 0; cur.players.forEach((p, i) => { if (u.has(p.id) || cur.chips[p.id] || cur.adjust[p.id]) last = i + 1; }); return last; };

/* ---- one game ---- */
function openForm(i = null) {
  const r = cur.rules;
  if (i !== null) {
    const g = cur.games[i];
    form = { id: g.id, seats: [...g.seats], text: g.scores.map((s) => String(s / 100)), bust: { ...g.bust }, yaki: [...(g.yaki || [])] };
  } else form = { id: null, seats: nextSeats(), text: Array(r.seats).fill(''), bust: {}, yaki: [] };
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
  const at = cur.games.findIndex((g) => g.id === form.id);
  const r = cur.rules, f = formState();
  const free = cur.players.length > r.seats;
  const busted = f.full ? f.vals.map((s, i) => (isBust(s, r) ? i : -1)).filter((i) => i >= 0) : [];
  return `<section class="pad game" id="game"><h2>${form.id === null ? `${cur.games.length + 1}回戦を記録` : `${at + 1}回戦を直す`}</h2>
  <p class="note">起家から順に並べます。点数は下2桁の00を除いて入れます。</p>
  <ul class="seats">${form.seats.map((id, i) => `<li><span class="wind">${WINDS[i]}</span><select id="seat${i}" data-seat="${i}" aria-label="${WINDS[i]}家の人">${cur.players.map((p) => `<option value="${esc(p.id)}" ${p.id === id ? 'selected' : ''}>${esc(name(p))}</option>`).join('')}</select>
    <button type="button" class="sign" data-act="sign" data-i="${i}" aria-label="${esc(nameOf(id))}の点数の正負を変える">±</button><span class="score"><input id="score${i}" data-score="${i}" type="text" inputmode="numeric" autocomplete="off" aria-label="${esc(nameOf(id))}の点数（100点単位）" value="${esc(form.text[i])}" placeholder="${f.auto === i ? f.vals[i] / 100 : ''}"><i>00</i></span><output id="out${i}" class="${f.res ? cls(f.res.pt[i]) : ''}">${f.res ? `<small>${f.res.ranks[i]}着</small> ${ptH(f.res.pt[i])}` : ''}</output></li>`).join('')}</ul>
  <p class="msg" id="formmsg" role="status">${formMessage(f)}</p>
  <div id="extras">${extrasView(f, busted)}</div>
  ${free ? `<p class="note" id="resting">抜け番 ${cur.players.filter((p) => !form.seats.includes(p.id)).map((p) => esc(name(p))).join('、')}</p>` : ''}
  <div class="row end">${form.id !== null ? '<button type="button" class="btn danger" data-act="delgame">削除</button>' : ''}<button type="button" class="btn" data-act="cancel">やめる</button><button type="button" class="btn main" data-act="savegame" id="savegame" ${f.res ? '' : 'disabled'}>${form.id === null ? '記録する' : '直す'}</button></div></section>`;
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
  return `${bookBar()}<div class="titleline"><h1><input id="title" class="title" type="text" maxlength="30" autocomplete="off" aria-label="集計表の名前" placeholder="麻雀成績表" value="${esc(cur.title)}"></h1><input id="date" type="date" value="${esc(cur.date)}" aria-label="日付"></div>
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
  <div class="row tools"><button type="button" class="btn" data-act="copy">結果の文をコピー</button><button type="button" class="btn" data-act="csv">CSVに書き出す</button><button type="button" class="btn" data-act="print">印刷する</button></div>${pastView()}`;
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
const sheetRow = (x, del) => { const keep = cur; cur = x; const t = tally(x).rows.filter((r) => r.place).sort((a, b) => b.total - a.total); const h = `<li><button type="button" class="open" data-act="open" data-v="${esc(x.id)}"><b>${esc(x.title || '麻雀成績表')}</b><span>${esc(x.date)}　${x.rules.seats}人打ち　${x.games.length}回</span><span>${t.length ? t.map((r) => `${esc(name(r))} ${ptH(r.total)}`).join('　') : '記録なし'}</span></button>${del ? `<button type="button" class="btn danger" data-act="delsheet" data-v="${esc(x.id)}" aria-label="${esc(x.title || '麻雀成績表')} ${esc(x.date)}を削除">削除</button>` : ''}</li>`; cur = keep; return h; };
function pastView() {
  const past = book.sheets.filter((x) => x.id !== cur.id);
  return `<section class="past"><div class="titleline"><h2>過去の記録</h2><div class="row"><button type="button" class="btn" data-act="new">次の集計表を作る</button>${past.length || bookKeys.length ? `<button type="button" class="btn" data-act="list">すべて見る</button>` : ''}</div></div>
  ${past.length ? `<ul class="sheets">${past.slice(0, 5).map((x) => sheetRow(x)).join('')}</ul>` : '<p class="note">次の集計表を作ると、この表はここに残ります。</p>'}</section>`;
}
let careerSeats = 0;
function careerView() {
  const kinds = [4, 3].filter((n) => book.sheets.some((x) => x.rules.seats === n && x.games.length));
  if (!kinds.length) return '';
  const n = kinds.includes(careerSeats) ? careerSeats : kinds[0];
  const list = careers(book.sheets, n);
  return `<section><div class="titleline"><h2>通算成績</h2>${kinds.length > 1 ? seg('career', kinds.map((k) => [k, `${k}人打ち`]), n, '卓の人数') : `<span class="note">${n}人打ち</span>`}</div>
  ${list.length ? `<div class="scroll"><table class="stats"><thead><tr><th>名前</th><th>合計</th><th>回数</th><th>平均着順</th><th>1着率</th><th>最高点</th></tr></thead><tbody>${list.map((x) => `<tr><th scope="row">${esc(x.name)}</th><td class="${cls(x.total)}"><b>${ptH(x.total)}</b></td><td>${x.games}</td><td>${x.games ? (x.rankSum / x.games).toFixed(2) : ''}</td><td>${x.games ? `${Math.round((x.first / x.games) * 100)}%` : ''}</td><td>${x.best === null ? '' : fmt(x.best)}</td></tr>`).join('')}</tbody></table></div><p class="note">名前が同じ人を1人として数えます。</p>` : '<p class="note">名前を入れた集計表があると、ここに通算が出ます。</p>'}</section>`;
}
function listView() {
  const books = ['local', ...bookKeys];
  return `${bookBar()}<div class="titleline"><h1>過去の記録</h1><div class="row"><button type="button" class="btn" data-act="back">${inBook ? '集計表に戻る' : '作成に戻る'}</button><button type="button" class="btn main" data-act="new">新しく作る</button></div></div>
  ${books.length > 1 ? `<div class="chips books" role="group" aria-label="記録帳">${books.map((k) => `<button type="button" class="chip" data-act="book" data-v="${k}" aria-pressed="${book.key === k}">${k === 'local' ? 'この端末だけの記録' : esc((k === book.key ? book : readBook(k)).name || '共有の記録')}</button>`).join('')}</div>` : ''}
  ${book.sheets.length ? `<ul class="sheets">${book.sheets.map((x) => sheetRow(x, true)).join('')}</ul>` : '<p class="empty">まだ集計表がありません。</p>'}
  ${careerView()}
  <div class="row tools"><button type="button" class="btn" data-act="backup" ${book.sheets.length ? '' : 'disabled'}>控えを書き出す</button><label class="btn filebtn">控えを読み込む<input id="restore" type="file" accept="application/json,.json" class="sr"></label></div>
  <p class="note">${shared() ? 'この記録は共有中です。直した内容は、リンクを知っている全員に届きます。' : '記録はこの端末のブラウザにだけあります。機種変更やブラウザのデータ削除の前に、控えを書き出してください。'}</p>`;
}

/* ---- sharing ---- */
let ending = false;
const shareUrl = () => `${location.origin}${location.pathname}#b=${book.key}`;
const STATUS = { live: '共有中', connecting: '接続中', offline: 'オフライン（つながると送ります）', error: '保存できません' };
function statusText() {
  if (!shared()) return canShare ? 'この端末だけ' : '';
  return status === 'live' && link?.waiting() ? '送信中' : STATUS[status] || '';
}
function bookBar() {
  if (!canShare) return '';
  return `<div class="bookbar"><span class="state ${shared() ? status : ''}" id="state" role="status">${statusText()}</span>${shared() ? `<b>${esc(book.name || '共有の記録')}</b>` : ''}<button type="button" class="btn ${shared() ? '' : 'main'}" data-act="share">${shared() ? 'QRとリンク' : 'ほかの人と共有する'}</button></div>`;
}
function showStatus() { const el = $('#state'); if (el) { el.textContent = statusText(); el.className = `state ${status}`; } }
function shareView() {
  if (!shared()) return `<div class="titleline"><h1>ほかの人と共有する</h1><button type="button" class="btn" data-act="back">戻る</button></div><section class="pad narrow">
    <label class="num"><span>記録帳の名前</span><span><input id="bookname" type="text" maxlength="30" autocomplete="off" placeholder="共有の記録" value="${esc(book.name)}"></span></label>
    <p>${book.sheets.length ? `この端末にある集計表${book.sheets.length}件を、過去の記録も含めて共有します。` : 'これから作る集計表を共有します。'}リンクを開いた人は、全員が見て直せます。</p>
    <p class="note">名前と点数が、共有用のサーバーに保存されます。リンクを知っている人は誰でも開けるので、渡す相手に気を付けてください。</p>
    <button type="button" class="btn main wide" data-act="publish">共有を始める</button></section>`;
  return `<div class="titleline"><h1>QRとリンク</h1><button type="button" class="btn" data-act="back">集計表に戻る</button></div><section class="pad narrow">
    <label class="num"><span>記録帳の名前</span><span><input id="bookname" type="text" maxlength="30" autocomplete="off" placeholder="共有の記録" value="${esc(book.name)}"></span></label>
    <div class="qrbox">${qrSVG(shareUrl(), '共有リンクのQRコード')}</div>
    <p class="note">読み取った人は、同じ集計表と過去の記録を見て直せます。</p>
    <div class="row">${navigator.share ? '<button type="button" class="btn main" data-act="sendlink">リンクを送る</button>' : ''}<button type="button" class="btn ${navigator.share ? '' : 'main'}" data-act="copylink">リンクをコピー</button></div></section>
    <section class="pad narrow"><h2>共有をやめる</h2>${ending ? '<p class="warn">全員の共有を終了し、サーバーから消します。開いたことのある人の端末には、記録の写しが残ります。</p><div class="row"><button type="button" class="btn danger" data-act="endyes">終了して消す</button><button type="button" class="btn" data-act="endno">やめない</button></div>' : '<div class="row"><button type="button" class="btn" data-act="leave">この端末から外す</button><button type="button" class="btn danger" data-act="end">全員の共有を終了する</button></div>'}</section>`;
}
const loadingView = () => `<h1>集計表</h1><p class="empty">${status === 'offline' ? '読み込めません。通信がつながると自動で開きます。' : '共有された記録を読み込んでいます。'}</p>${status === 'offline' ? '<button type="button" class="btn" data-act="leave">この端末の記録に戻る</button>' : ''}`;

// Changes by others are drawn at once, unless someone is typing here: then as soon as they leave the field.
let stale = false;
const typing = () => { const a = document.activeElement; return !!a && root.contains(a) && a.matches('input:not([type=file]), select'); };
function softRender() { if (typing() || held) { stale = true; showStatus(); } else render(); }
root.addEventListener('focusout', () => setTimeout(() => { if (stale && !typing() && !held) render(); }, 120));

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
  const ends = rows.map((r) => ({ r, c: colorOf(r.id), y: y(r.run[n] / 10) })).sort((a, b) => a.y - b.y);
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
    tip.innerHTML = `<b>${i ? `${i}回戦まで` : '開始'}</b>${[...rows].sort((a, b) => b.run[i] - a.run[i]).map((r) => `<span><i style="background:${colorOf(r.id)}"></i>${esc(name(r))} ${ptH(r.run[i])}</span>`).join('')}`;
    tip.style.left = `${Math.max(0, Math.min(W - tip.offsetWidth, x(i) > W / 2 ? x(i) - tip.offsetWidth - 10 : x(i) + 10))}px`;
  };
  box.onpointerleave = () => { tip.hidden = true; hair.setAttribute('visibility', 'hidden'); };
}
new ResizeObserver(() => drawChart()).observe(root);

function render() {
  stale = false;
  paint(root, { setup: setupView, list: listView, share: shareView, loading: loadingView, sheet: sheetView }[view]());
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
async function copy(text, done = '結果をコピーしました') {
  try { await navigator.clipboard.writeText(text); toast(done); } catch {
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    document.body.append(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove();
    toast(ok ? done : 'コピーできませんでした');
  }
}

/* ---- events ---- */
const undoable = (text, back) => toast(text, { label: '戻す', run: () => { if (back() === false) return; form = null; detail = null; view = 'sheet'; store(); render(); } });
const ACTS = {
  preset: (d) => { Object.assign(cur.rules, structuredClone(PRESETS[cur.rules.seats][d.i][1])); if (inBook) store(); },
  start: () => { store(); view = 'sheet'; if (!cur.games.length) { openForm(); return true; } },
  setup: () => { view = 'setup'; form = null; },
  list: () => { view = 'list'; form = null; },
  new: () => { cur = newSheet(cur.rules.seats, inBook ? cur : null); inBook = false; view = 'setup'; form = null; detail = null; },
  open: (d) => { cur = book.sheets.find((x) => x.id === d.v); inBook = true; save('sheet', cur.id); view = 'sheet'; form = null; detail = null; scrollTo(0, 0); },
  delsheet: (d) => {
    const i = book.sheets.findIndex((x) => x.id === d.v), x = book.sheets[i], { key } = book;
    book.sheets.splice(i, 1); if (shared()) book.gone.push(x.id);
    if (cur === x) { cur = book.sheets[0] || newSheet(); inBook = book.sheets.length > 0; }
    keepBook(); link?.push();
    toast(shared() ? '共有中の全員から集計表を削除しました' : '集計表を削除しました', { label: '戻す', run: () => {
      if (book.key !== key || book.sheets.some((y) => y.id === x.id)) return;
      book.gone = book.gone.filter((id) => id !== x.id); book.sheets.splice(i, 0, x); keepBook(); link?.push(); render();
    } });
  },
  back: () => { view = inBook ? 'sheet' : 'setup'; },
  share: () => { view = 'share'; ending = false; scrollTo(0, 0); },
  book: (d) => { openBook(d.v); view = 'list'; },
  publish: async () => {
    const key = newKey(), was = book;
    try {
      const base = await publish(key, was.name, was.sheets);
      if (book !== was) return true;
      save(`book.${key}`, { name: was.name, sheets: was.sheets, base, gone: [] });
      save('book.local', { name: '', sheets: [] });
      openBook(key); view = 'share'; render();
    } catch { toast('共有を始められませんでした。通信を確かめてください'); }
    return true;
  },
  copylink: () => { copy(shareUrl(), 'リンクをコピーしました'); return true; },
  sendlink: () => { navigator.share({ title: book.name || '麻雀の集計表', url: shareUrl() }).catch(() => {}); return true; },
  leave: () => { const key = book.key; link?.stop(); link = null; dropBook(key); openBook('local'); view = 'list'; toast('この端末の一覧から外しました。リンクを開くと戻せます'); },
  end: () => { ending = true; },
  endno: () => { ending = false; },
  endyes: async () => { try { await erase(book.key); } catch { toast('終了できませんでした。通信を確かめてください'); } return true; },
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
    const at = form.id === null ? -1 : cur.games.findIndex((x) => x.id === form.id);
    const g = { id: form.id ?? uid(), at: cur.games[at]?.at ?? Date.now(), seats: form.seats, scores: f.vals, bust: Object.fromEntries(Object.entries(f.bust).map(([a, b]) => [form.seats[a], form.seats[b]])), yaki: form.yaki.filter((x) => form.seats.includes(x)) };
    if (at < 0) cur.games.push(g); else cur.games[at] = g;
    form = null; detail = null; store(); render(); $('.ledgerwrap').scrollIntoView({ block: 'nearest' }); return true;
  },
  delgame: () => { const i = cur.games.findIndex((x) => x.id === form.id), [g] = cur.games.splice(i, 1), { id } = cur, { key } = book; form = null; detail = null; store(); undoable(`${i + 1}回戦を削除しました`, () => { const sheet = book.key === key && book.sheets.find((x) => x.id === id); if (!sheet) return false; if (!sheet.games.some((x) => x.id === g.id)) sheet.games.splice(i, 0, g); cur = sheet; inBook = true; return true; }); },
  copy: () => { copy(resultText()); return true; },
  csv: () => { download(`麻雀成績表_${cur.date}.csv`, csvText(), 'text/csv'); return true; },
  print: () => { window.print(); return true; },
  backup: () => { download(`点箱_控え_${today()}.json`, JSON.stringify({ app: 'tenbako', version: 1, sheets: book.sheets }, null, 1), 'application/json'); return true; },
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
  } else if (set === 'career') careerSeats = Number(v);
  else if (set) { cur.rules[set] = v === 'true' ? true : v === 'false' ? false : v; if (inBook) store(); }
  else if (step) {
    const n = cur.players.length + Number(d);
    if (n > cur.players.length) cur.players.push({ id: uid() + n, name: '' }); else cur.players.pop();
    if (inBook) store();
  } else return;
  render();
});
const toNum = (t) => { const x = t.replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 65248)).replace(/[−ー－▲]/g, '-').replace(/[,\s+＋]/g, ''); return x !== '' && Number.isFinite(Number(x)) ? Number(x) : null; };
root.addEventListener('input', (ev) => {
  const el = ev.target, { name: ni, score } = el.dataset;
  if (ni !== undefined) { cur.players[ni].name = el.value; if (inBook) store(); }
  else if (score !== undefined) { form.text[score] = el.value; refreshForm(); }
  else if (el.id === 'bookname') { book.name = el.value; keepBook(); link?.push(); }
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
    if (inBook) store();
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
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { held = false; if (later || stale) { later = false; setTimeout(() => { if (!typing() || !stale) render(); }, 60); } }, true);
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
    const { key } = book, before = book.sheets, same = before.filter((x) => ids.has(x.id)).length;
    book.sheets = [...good, ...before.filter((x) => !ids.has(x.id))];
    book.gone = book.gone.filter((id) => !ids.has(id));
    if (ids.has(cur.id)) cur = book.sheets.find((x) => x.id === cur.id);
    keepBook(); link?.push();
    toast(`${good.length}件を読み込みました${same ? `（${same}件は上書き）` : ''}`, { label: '戻す', run: () => {
      if (book.key !== key) return;
      const old = new Set(before.map((x) => x.id));
      if (shared()) book.gone.push(...[...ids].filter((id) => !old.has(id)));
      book.sheets = [...book.sheets.filter((x) => !ids.has(x.id)), ...before.filter((x) => ids.has(x.id))].sort((a, b) => b.at - a.at);
      cur = book.sheets.find((x) => x.id === cur.id) || book.sheets[0] || newSheet(); inBook = book.sheets.includes(cur);
      keepBook(); link?.push(); render();
    } });
  } catch { toast('読み込めませんでした。点箱で書き出した控えを選んでください'); }
}
addEventListener('hashchange', () => { const k = keyInUrl(); if (k && k !== book.key) { openBook(k); render(); } });
// Another tab of this browser wrote the same book.
addEventListener('storage', (ev) => { if (ev.key !== 'tenbako.book.local' || shared() || !inBook || form || typing()) return; book = readBook('local'); const { id } = cur; cur = book.sheets.find((x) => x.id === id) || cur; inBook = book.sheets.includes(cur); if (!inBook) pickSheet(); render(); });
navigator.storage?.persist?.().catch(() => {}); // ask the browser not to clear the records by itself
{
  const last = load('book', 'local');
  openBook(keyInUrl() || (canShare && bookKeys.includes(last) ? last : 'local'));
}
render();
