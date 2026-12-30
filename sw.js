// Network first, so an update shows at once; the stored copy is used without a connection.
const CACHE = 'tenbako-3';
const FILES = ['./', 'keisan.html', 'hyo.html', 'css/style.css', 'img/icon.svg', 'img/sangen.png', 'img/sangen3.png', 'manifest.webmanifest', ...['engine', 'tiles', 'common', 'calc', 'table', 'ledger', 'ledger-page', 'sheets', 'sync', 'config', 'qr'].map((f) => `js/${f}.js`)];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('tenbako-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const { origin, hostname } = new URL(e.request.url);
  const font = hostname === 'fonts.googleapis.com' || hostname === 'fonts.gstatic.com';
  if (origin !== location.origin && !font) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (font) { const hit = await cache.match(e.request); if (hit) return hit; }
    try {
      const res = await fetch(e.request);
      if (res.ok || res.type === 'opaque') cache.put(e.request, res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      throw err;
    }
  })());
});
