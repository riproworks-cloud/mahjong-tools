// Keeps one shared score book equal on every device, through the REST interface of Firebase Realtime Database.
import { DB } from './config.js';
import { flat, unflat, changes, apply } from './sheets.js';

export const canShare = !!DB;
export const okKey = (k) => typeof k === 'string' && /^[A-Za-z0-9]{22}$/.test(k);
export function newKey() {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return [...crypto.getRandomValues(new Uint32Array(22))].map((n) => abc[n % 62]).join('');
}
const url = (key) => `${DB}/b/${key}.json`;
const where = (p) => (p === 'n' ? 'n' : `h/${p}`);
const okPart = (x) => /^[\w-]{1,40}$/.test(x) && x !== '__proto__';

/** Server tree to flat map: h/<sheet>/<part>/<id>. */
function toMap(tree) {
  const m = { n: typeof tree?.n === 'string' ? tree.n : '' };
  for (const [s, parts] of Object.entries(tree?.h || {})) for (const [part, ids] of Object.entries(parts || {})) {
    if (ids && typeof ids === 'object') for (const [id, v] of Object.entries(ids)) if ([s, part, id].every(okPart)) m[`${s}/${part}/${id}`] = v;
  }
  return m;
}
/** One stream event (path below the book, new value) as a patch for the flat map. */
function toPatch(path, data) {
  const at = path.split('/').filter(Boolean);
  if (at[0] === 'n') return { n: typeof data === 'string' ? data : '' };
  if (at[0] !== 'h' || !at.slice(1).every(okPart)) return {};
  const base = at.slice(1).join('/');
  const out = base ? { [base]: null } : {};
  const walk = (p, v) => { if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (okPart(k)) walk(p ? `${p}/${k}` : k, x); } else if (v !== null && v !== undefined) out[p] = v; };
  walk(base, data);
  return out;
}
const canon = (map) => flat(unflat(map), map.n);

/**
 * book: { key, name, sheets, base, gone }. `base` is the last known content of the server; what differs from it is
 * still to be sent, also after a reload without a connection.
 * on.change(): the book got other people's changes. on.status(text). on.gone(existed): the book is not on the server.
 */
export function connect(book, on) {
  let es = null, busy = false, stopped = false, timer = 0, retry = 0, seen = false;
  const pending = () => changes(canon(book.base), flat(book.sheets, book.name), book.gone);

  function receive(newBase) {
    const mine = pending();
    book.base = newBase;
    book.gone = book.gone.filter((id) => Object.keys(newBase).some((p) => p.startsWith(`${id}/`)));
    const before = JSON.stringify(flat(book.sheets, book.name));
    const map = apply(canon(newBase), mine);
    if (JSON.stringify(canon(map)) !== before) { book.sheets = unflat(map); book.name = map.n; on.change(true); } else on.change(false);
  }
  function listen() {
    if (stopped || es) return;
    es = new EventSource(url(book.key));
    es.addEventListener('put', (e) => {
      const { path, data } = JSON.parse(e.data);
      if (path === '/') {
        if (data === null) { stop(); on.gone(seen || Object.keys(book.base).length > 1); return; }
        seen = true; receive(toMap(data));
      } else receive(apply(book.base, toPatch(path, data)));
      on.status('live'); push();
    });
    es.addEventListener('patch', (e) => {
      const { path, data } = JSON.parse(e.data);
      let map = book.base;
      for (const [k, v] of Object.entries(data || {})) map = apply(map, toPatch(`${path}/${k}`, v));
      receive(map);
    });
    es.addEventListener('cancel', () => { close(); on.status('error'); });
    es.onerror = () => { on.status('offline'); if (es?.readyState === 2) { close(); later(); } };
  }
  const close = () => { es?.close(); es = null; };
  const later = () => { clearTimeout(retry); retry = setTimeout(() => { listen(); push(); }, 5000); };
  /** Send what is not on the server yet; calls close together become one. */
  function push() { clearTimeout(timer); timer = setTimeout(send, 300); }
  async function send() {
    if (stopped || !seen) return; // first know the server's content
    if (busy) { push(); return; }
    const out = pending();
    const paths = Object.keys(out);
    if (!paths.length) return;
    busy = true;
    const was = Object.fromEntries(paths.map((p) => [p, book.base[p]]));
    try {
      const res = await fetch(url(book.key), { method: 'PATCH', body: JSON.stringify(Object.fromEntries(paths.map((p) => [where(p), out[p]]))) });
      if (stopped) return;
      if (!res.ok) { on.status('error'); return; }
      // The stream may already have brought newer values for some of these.
      book.base = apply(book.base, Object.fromEntries(paths.filter((p) => book.base[p] === was[p]).map((p) => [p, out[p]])));
      book.gone = book.gone.filter((id) => out[id] !== null);
      on.change(false);
      if (Object.keys(pending()).length) push();
    } catch { if (!stopped) { on.status('offline'); later(); } } finally { busy = false; }
  }
  let sleep = 0;
  const wake = () => {
    clearTimeout(sleep);
    if (document.hidden) sleep = setTimeout(close, 60000); else { listen(); push(); }
  };
  const online = () => { close(); listen(); };
  function stop() { stopped = true; close(); clearTimeout(timer); clearTimeout(retry); clearTimeout(sleep); document.removeEventListener('visibilitychange', wake); removeEventListener('online', online); }
  document.addEventListener('visibilitychange', wake);
  addEventListener('online', online);
  on.status('connecting');
  listen();
  return { push, stop, waiting: () => Object.keys(pending()).length > 0 };
}

/** Put a book on the server for the first time. Resolves to its base. */
export async function publish(key, name, sheets) {
  const map = flat(sheets, name), tree = { v: 1, n: name, h: {} };
  for (const [p, v] of Object.entries(map)) {
    if (p === 'n') continue;
    const [s, part, id] = p.split('/');
    ((tree.h[s] ??= {})[part] ??= {})[id] = v;
  }
  const res = await fetch(url(key), { method: 'PUT', body: JSON.stringify(tree) });
  if (!res.ok) throw new Error(String(res.status));
  return map;
}
export async function erase(key) {
  const res = await fetch(url(key), { method: 'DELETE' });
  if (!res.ok) throw new Error(String(res.status));
}
