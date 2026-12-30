// Shared by all pages: storage, small DOM helpers, rule settings, toast.
import { DEFAULT_RULES } from './engine.js';
import { stickSVG } from './tiles.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = (n) => Number(n).toLocaleString('en-US');

export function load(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(`tenbako.${key}`)); return v ?? fallback; } catch { return fallback; }
}
/** Returns false when the browser refuses to store (private mode, full). */
export function save(key, value) {
  try { localStorage.setItem(`tenbako.${key}`, JSON.stringify(value)); return true; } catch { return false; }
}

const RULE_VALUES = {
  players: [4, 3], kuitan: [true, false], kiriage: [false, true], doubleWindFu: [4, 2], kazoe: [true, false],
  doubleYakuman: [false, true], stackYakuman: [true, false], sanmaTsumo: ['loss', 'split', 'plus'], honba: [300, 1500], honba3: [200, 300, 1000],
};
export function loadRules() {
  const saved = load('rules', {}) || {};
  const rules = { ...DEFAULT_RULES };
  for (const [k, ok] of Object.entries(RULE_VALUES)) if (ok.includes(saved[k])) rules[k] = saved[k];
  return rules;
}
export const saveRules = (rules) => save('rules', rules);

let toastTimer;
/** Short message at the bottom; `action` adds a button such as undo. */
export function toast(text, action) {
  $('.toast')?.remove();
  const el = document.createElement('div');
  el.className = 'toast'; el.setAttribute('role', 'status');
  el.append(Object.assign(document.createElement('span'), { textContent: text }));
  if (action) {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: action.label });
    b.onclick = () => { el.remove(); action.run(); };
    el.append(b);
  }
  document.body.append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), action ? 7000 : 3200);
}

/** A row of buttons where one is pressed. */
export const seg = (id, options, value, label) => `<div class="seg" role="group" aria-label="${esc(label)}">${options.map(([v, t]) => `<button type="button" data-set="${id}" data-v="${v}" aria-pressed="${String(v) === String(value)}">${t}</button>`).join('')}</div>`;
export const stepper = (id, value, min, max, label) => `<div class="step" role="group" aria-label="${esc(label)}"><button type="button" data-step="${id}" data-d="-1" aria-label="${esc(label)}を減らす" ${value <= min ? 'disabled' : ''}>−</button><output>${value}</output><button type="button" data-step="${id}" data-d="1" aria-label="${esc(label)}を増やす" ${value >= max ? 'disabled' : ''}>＋</button></div>`;

/** Replace innerHTML without losing keyboard focus on the button that was used. */
export function paint(el, html) {
  const a = document.activeElement;
  let find = null;
  if (a && el.contains(a)) {
    const attrs = ['data-set', 'data-v', 'data-step', 'data-d', 'data-act', 'data-t', 'data-i', 'id'].filter((n) => a.hasAttribute(n));
    if (attrs.length) find = attrs.map((n) => `[${n}="${CSS.escape(a.getAttribute(n))}"]`).join('');
  }
  el.innerHTML = html;
  if (find) $(find, el)?.focus({ preventScroll: true });
}

const lid = $('.lid');
if (lid) {
  lid.innerHTML = [10000, 5000, 1000, 100].map((v) => stickSVG(v)).join('');
}

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
