// Point table page: han x fu grid, fu reference, yaku list.
import { points } from './engine.js';
import { tileSVG, tileLabel, stickSVG, toSticks } from './tiles.js';
import { $, fmt, load, save, loadRules, saveRules, seg, stepper, paint } from './common.js';

const root = $('#hyo');
const rules = loadRules();
const FU = [20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110];
const LEVELS = [[5, '満貫', '5翻'], [6, '跳満', '6-7翻'], [8, '倍満', '8-10翻'], [11, '三倍満', '11-12翻'], [14, '役満', '']];

const old = load('table', null) || {};
const v = { dealer: old.dealer === true, honba: Number.isInteger(old.honba) ? Math.min(20, Math.max(0, old.honba)) : 0, open: old.open === true, pick: [3, 30] };
if (Array.isArray(old.pick) && FU.includes(old.pick[1]) && [1, 2, 3, 4, ...LEVELS.map((l) => l[0])].includes(old.pick[0])) v.pick = old.pick;

const get = (han, fu, tsumo) => {
  if (han < 5 && fu === 20 && (!tsumo || han < 2)) return null; // closed pinfu tsumo only
  if (han < 5 && fu === 25 && han < (tsumo ? 3 : 2)) return null; // seven pairs is 2 han, tsumo adds 1
  return points({ han, fu, dealer: v.dealer, tsumo, honba: v.honba, yakuman: han === 14 ? 1 : 0 }, rules);
};
const tsumoText = (p) => (p.dealer ? `${fmt(p.fromChild)}オール` : `${fmt(p.fromChild)}/${fmt(p.fromDealer)}`);
const picked = (han, fu) => v.pick[0] === han && (han >= 5 || v.pick[1] === fu);
function cell(han, fu, span = 1) {
  const ron = get(han, fu, false), tsumo = get(han, fu, true);
  if (!ron && !tsumo) return `<td class="no">—</td>`;
  const lv = (ron || tsumo).level;
  return `<td class="${lv ? 'lv' : ''}" colspan="${span}"><button type="button" data-act="pick" data-v="${han}" data-t="${fu}" aria-pressed="${picked(han, fu)}"><b>${ron ? fmt(ron.total) : '—'}</b><span>${tsumo ? tsumoText(tsumo) : '—'}</span></button></td>`;
}
function slip() {
  const [han, fu] = v.pick;
  const ron = get(han, fu, false), tsumo = get(han, fu, true);
  const any = ron || tsumo;
  if (!any) return { slip: '', dock: '' };
  const name = han >= 5 ? LEVELS.find((l) => l[0] === han)[1] : `${han}翻 ${fu}符${any.level ? `　${any.level}` : ''}`;
  const li = (who, n) => `<li><span>${who}</span><b>${fmt(n)}</b><div class="sticks">${toSticks(n).map(([x, c]) => `<span>${stickSVG(x)}×${c}</span>`).join('')}</div></li>`;
  const rows = [ron ? li('ロン　放銃した人が払う', ron.ron) : '', !tsumo ? '' : tsumo.dealer ? li(`ツモ　子 ${tsumo.children}人がそれぞれ払う`, tsumo.fromChild) : li('ツモ　親が払う', tsumo.fromDealer) + li(`ツモ　子${tsumo.children > 1 ? ` ${tsumo.children}人がそれぞれ` : 'が'}払う`, tsumo.fromChild)];
  return {
    slip: `<div class="slip framed"><p class="who"><span>${v.dealer ? '親' : '子'}の${name}</span><span>${v.honba ? `${v.honba}本場` : ''}</span></p><div class="in"><ul class="pays">${rows.join('')}</ul></div></div>`,
    dock: `<span>${v.dealer ? '親' : '子'} ${name}<br>ツモ ${tsumo ? tsumoText(tsumo) : 'なし'}</span><b>${ron ? fmt(ron.total) : fmt(tsumo.total)}点</b>`,
  };
}

const T = (x) => { const o = []; let n = ''; for (const c of x) { if (/\d/.test(c)) n += c; else if (c === ' ') o.push(null); else { const b = { m: 0, p: 9, s: 18, z: 27 }[c]; for (const d of n) o.push(b + +d - 1); n = ''; } } return o; };
const tiles = (x) => `<span class="ex" role="img" aria-label="${T(x).map((t) => (t === null ? '、' : tileLabel(t))).join('')}">${T(x).map((t) => (t === null ? '<i></i>' : `<span class="tile">${tileSVG(t)}</span>`)).join('')}</span>`;
const HAND = '234p 567p 345s 678s 99s';
// Examples use only tiles that a three-player set also has, except 三色同順.
// name, closed han, open han (0: closed only), condition, example
const YAKU = [
  ['立直', 1, 0, '門前でテンパイを宣言する。', ''], ['一発', 1, 0, '立直から1巡以内に、鳴きが入らず和了する。', ''],
  ['門前清自摸和', 1, 0, '鳴かずにツモで和了する。', ''], ['平和', 1, 0, '順子4組、役牌でない雀頭、両面待ち。', HAND],
  ['断么九', 1, 1, '2から8の数牌だけ。鳴きを認めないルールもある。', '234p 456p 678s 333s 55s'], ['一盃口', 1, 0, '同じ種類の同じ順子が2組。', '223344p'],
  ['役牌', 1, 1, '白・發・中、場風、自風の刻子。1組ごとに1翻、場風と自風が重なる牌は2翻。', '777z'], ['海底摸月・河底撈魚', 1, 1, '最後のツモ、または最後の捨て牌で和了する。', ''],
  ['嶺上開花', 1, 1, '槓のあとに引いた牌で和了する。', ''], ['槍槓', 1, 1, 'ほかの人が加槓した牌でロンする。', ''],
  ['ダブル立直', 2, 0, '誰も鳴いていない、自分の最初の打牌で立直する。', ''], ['オープン立直', 2, 0, '待ちの牌を見せて立直する。立直の1翻を含む。採用しないルールもある。', ''], ['七対子', 2, 0, '違う対子が7組。25符で計算する。', '11m 44p 77p 99p 22s 88s 66z'],
  ['三色同順', 2, 1, '萬子・筒子・索子で同じ数の順子。', '345m 345p 345s'], ['一気通貫', 2, 1, '同じ種類で123・456・789。', '123456789p'],
  ['混全帯么九', 2, 1, 'すべての組と雀頭に1・9・字牌が入る。', '123p 789p 111s 99m 777z'], ['対々和', 2, 2, '刻子か槓子が4組。', '999m 666p 888p 111s 33z'],
  ['三暗刻', 2, 2, '暗刻か暗槓が3組。ロンで完成した刻子は数えない。', '111m 555p 777s'], ['三色同刻', 2, 2, '3種類で同じ数の刻子。', '111m 111p 111s'],
  ['三槓子', 2, 2, '槓子が3組。', '9999m 6666p 9999s'], ['小三元', 2, 2, '三元牌の刻子2組と雀頭。役牌2翻が別に付く。', '555z 666z 77z'], ['混老頭', 2, 2, '1・9と字牌だけ。対々和か七対子が別に付く。', '111m 999p 999s 222z 55z'],
  ['二盃口', 3, 0, '一盃口が2組。', '223344p 667788s'], ['混一色', 3, 2, '1種類の数牌と字牌だけ。', '123p 555p 789p 222z 66z'], ['純全帯么九', 3, 2, 'すべての組と雀頭に1か9が入る。', '123p 789p 123s 999s 11m'],
  ['清一色', 6, 5, '1種類の数牌だけ。', '23344555678999s'],
  ['国士無双', 13, 0, '么九牌13種と、そのうち1枚の対子。', '19m19p19s12345677z'], ['四暗刻', 13, 0, '暗刻か暗槓が4組。', '111m 444p 777p 333s 99s'], ['大三元', 13, 13, '白・發・中の刻子。', '555z 666z 777z'],
  ['字一色', 13, 13, '字牌だけ。', '111z 222z 555z 666z 77z'], ['小四喜', 13, 13, '風牌の刻子3組と雀頭。', '111z 222z 333z 44z'], ['大四喜', 13, 13, '風牌の刻子4組。', '111z 222z 333z 444z'],
  ['緑一色', 13, 13, '索子の2・3・4・6・8と發だけ。', '223344s 666s 888s 66z'], ['清老頭', 13, 13, '1と9だけ。', '111m 999m 111p 999s 11s'], ['四槓子', 13, 13, '槓子が4組。', '1111m 5555p 8888p 1111s'],
  ['九蓮宝燈', 13, 0, '同じ種類で1112345678999と、どれか1枚。', '11123455678999p'], ['天和・地和', 13, 0, '親の配牌、または誰も鳴く前の子の最初のツモで和了する。暗槓が入っても成立しない。', ''],
];
const HAN_NAMES = { 1: '1翻', 2: '2翻', 3: '3翻', 6: '6翻', 13: '役満' };
const three = () => rules.players === 3;
const yakuList = () => [1, 2, 3, 6, 13].map((h) => {
  const list = YAKU.filter((y) => y[1] === h && (!v.open || y[2]) && !(three() && ['三色同順'].includes(y[0])));
  return list.length ? `<h3>${HAN_NAMES[h]}</h3><ul class="yakulist">${list.map(([n, c, o, d, ex]) => `<li><div><b>${n}</b><em class="${o ? '' : 'closed'}">${!o ? '門前だけ' : o < c ? `鳴くと${o}翻` : ''}</em></div><p>${d}</p>${ex ? tiles(ex) : ''}</li>`).join('')}</ul>` : '';
}).join('');

const FUROWS = [['明刻', 2, 4], ['暗刻', 4, 8], ['明槓', 8, 16], ['暗槓', 16, 32]];
function render() {
  save('table', v); saveRules(rules);
  const s = slip();
  const yes = [[true, 'あり'], [false, 'なし']];
  paint(root, `<h1>点数表</h1>
  <div class="controls">${seg('v.dealer', [[false, '子'], [true, '親']], v.dealer, '親か子か')}${seg('r.players', [[4, '4人'], [3, '3人']], rules.players, '人数')}<span class="lab">本場 ${stepper('v.honba', v.honba, 0, 20, '本場')}</span><span class="lab">切り上げ満貫 ${seg('r.kiriage', yes, rules.kiriage, '切り上げ満貫')}</span>${three() ? `<span class="lab">ツモの北家分 ${seg('r.sanmaTsumo', [['loss', 'なし'], ['split', '2人で折半'], ['plus', '各1,000点']], rules.sanmaTsumo, 'ツモの北家分')}</span>` : ''}</div>
  <div class="cols"><div><table class="ptable"><caption>上の数字がロン、下がツモ${v.dealer ? '' : '（子・親の順）'}。押すと点棒の内訳が出ます。</caption><thead><tr><th scope="col">符</th>${[1, 2, 3, 4].map((h) => `<th scope="col">${h}翻</th>`).join('')}</tr></thead><tbody>${FU.map((f) => `<tr><th scope="row">${f}<small>符</small></th>${[1, 2, 3, 4].map((h) => cell(h, f)).join('')}</tr>`).join('')}</tbody></table>
  <table class="ptable limit"><thead><tr><th scope="col">5翻から</th><th scope="col">${v.dealer ? '親' : '子'}の点数</th></tr></thead><tbody>${LEVELS.map(([h, n, t]) => `<tr><th scope="row"><small>${n}</small> ${t.replace('翻', '')}<small>${t ? '翻' : ''}</small></th>${cell(h, 30)}</tr>`).join('')}</tbody></table></div>
  <aside>${s.slip}<h2>符の付き方</h2><table class="fu"><thead><tr><th></th><th>2から8</th><th>1・9・字牌</th></tr></thead><tbody>${FUROWS.map(([n, a, b]) => `<tr><th scope="row">${n}</th><td>${a}</td><td>${b}</td></tr>`).join('')}</tbody></table>
  <dl class="fulist"><dt>どの手にも付く</dt><dd>20</dd><dt>門前でロン</dt><dd>10</dd><dt>ツモ（平和は付かない）</dt><dd>2</dd><dt>嵌張・辺張・単騎待ち</dt><dd>2</dd><dt>役牌の雀頭</dt><dd>2</dd><dt>場風と自風が重なる雀頭</dt><dd>${rules.doubleWindFu}</dd></dl>
  <p class="note">合計の1の位を切り上げます。ロンで完成した刻子は明刻として数えます。七対子は25符で固定、平和のツモは20符、鳴いてほかに符のない手のロンは30符です。連風牌の雀頭を2符にするルールもあり、点数計算の設定で変えられます。</p></aside></div>
  <section class="yakus"><div class="titleline"><h2>役の一覧</h2>${seg('v.open', [[false, 'すべて'], [true, '鳴ける役だけ']], v.open, '役の絞り込み')}</div>${yakuList()}</section>`);
  $('#hyodock')?.remove();
  root.insertAdjacentHTML('beforeend', `<div class="dock" id="hyodock">${s.dock}</div>`);
}
root.addEventListener('click', (ev) => {
  const b = ev.target.closest('button');
  if (!b) return;
  const { set, v: val, step, d, act, t } = b.dataset;
  if (set) { const [o, k] = set.split('.'); ({ v, r: rules })[o][k] = val === 'true' ? true : val === 'false' ? false : Number.isNaN(Number(val)) ? val : Number(val); }
  else if (step) v.honba = Math.min(20, Math.max(0, v.honba + Number(d)));
  else if (act === 'pick') v.pick = [Number(val), Number(t)];
  else return;
  render();
});
document.body.classList.add('hasdock');
render();
