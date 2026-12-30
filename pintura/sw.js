const V = 'pintura-v2';
const SHELL = ['./', './index.html', './app.js', './data.js', './manifest.webmanifest', './icon.svg'];
const TILES = 'pintura-tiles-v2', LIB = 'pintura-lib-v1', MAXT = 2500;
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, {cache: 'reload'})))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => ![V, TILES, LIB].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
async function trim(name) { const c = await caches.open(name); const ks = await c.keys(); for (let i = 0; i < ks.length - MAXT; i++) await c.delete(ks[i]); }
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (/tile\.openstreetmap\.org|arcgisonline\.com/.test(u.host)) {
    e.respondWith(caches.open(TILES).then(async c => { const hit = await c.match(e.request); if (hit) return hit; const r = await fetch(e.request); if (r.ok) { c.put(e.request, r.clone()); if (Math.random() < .03) trim(TILES); } return r; }));
    return;
  }
  if (u.host === 'cdnjs.cloudflare.com') {
    e.respondWith(caches.open(LIB).then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })));
    return;
  }
  if (u.origin === location.origin) {
    // primero internet (siempre la versión nueva), si no hay señal usa la copia guardada
    e.respondWith(caches.open(V).then(c => {
      const net = fetch(e.request, {cache: 'no-cache'}).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
      const slow = new Promise(res => setTimeout(() => res(null), 3500));
      return Promise.race([net.catch(() => null), slow]).then(r => r || c.match(e.request, {ignoreSearch: true}).then(h => h || net));
    }));
  }
});
