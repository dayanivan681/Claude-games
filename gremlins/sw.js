// Offline cache for the flight. Cache first, so the game opens instantly with no network, on a plane's
// captive-portal wifi too; the cache is refreshed in the background whenever a real connection answers.
const CACHE = 'gremlins-v4';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './js/texts.js', './js/data.js', './js/art.js', './js/audio.js', './js/game.js', './js/render.js', './js/ui.js',
  './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-512-maskable.png', '../juegos.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(ASSETS.map(a => fetch(a, { cache: 'no-cache' }).then(r => { if (r.ok && !r.redirected) return c.put(a, r); })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('gremlins-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await c.match('./index.html') : null);
    // only a genuine same-origin answer replaces the cached copy (never a portal redirect page)
    const net = fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
      .then(res => { if (res && res.ok && !res.redirected && res.type === 'basic') c.put(req.url.split('?')[0], res.clone()); return res; })
      .catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || Response.error();
  }));
});
