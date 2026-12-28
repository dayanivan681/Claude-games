// Offline cache: network first (always the latest build when online), cached copy when offline.
const CACHE = 'bomblast-v57';   // = BUILD in index.html
const ASSETS = ['./', './index.html', './js/worlds.js', './js/levels.js', './js/board.js', './js/net.js', './js/qr.js', './js/online.js', './js/board3d.js', './js/fx3d.js', './js/chars3d.js', './js/kit3d.js', './js/rig3d.js', './js/bombers3d.js', './models/bomber-kit.js', './models/bombers-color.webp', './models/bombers-normal.webp', './models/bombers-finish.webp', './models/flat.webp', './js/forest3d.js', './models/forest-kit.js', './models/forest-s-color.webp', './models/forest-s-normal.webp', './models/forest-d-color.webp', './models/forest-d-normal.webp', './js/desert3d.js', './models/desert-kit.js', './models/desert-s-color.webp', './models/desert-s-normal.webp', './models/desert-d-color.webp', './models/desert-d-normal.webp', './js/snow3d.js', './models/snow-kit.js', './models/snow-s-color.webp', './models/snow-s-normal.webp', './models/snow-d-color.webp', './models/snow-d-normal.webp', './js/enemies3d.js', './models/enemy-kit.js', './models/enemies-color.webp', './models/enemies-normal.webp', './models/enemies-finish.webp', './vendor/utils/BufferGeometryUtils.js', './vendor/three.module.min.js', './vendor/postprocessing/Pass.js', './vendor/postprocessing/UnrealBloomPass.js', './vendor/shaders/CopyShader.js', './vendor/shaders/LuminosityHighPassShader.js', './manifest.webmanifest', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png', './icons/hero.webp', './icons/bomber-0.webp', './icons/bomber-1.webp', './icons/bomber-2.webp', './icons/bomber-3.webp', '../juegos.js', './js/air3d.js', './js/spray3d.js', './js/grade3d.js', './js/volcano3d.js', './models/volcano-kit.js', './models/volcano-s-color.webp', './models/volcano-s-normal.webp', './models/volcano-s-finish.webp', './models/volcano-d-color.webp', './models/volcano-d-normal.webp', './models/volcano-d-finish.webp'];

self.addEventListener('install', e => {
  // one missing file (e.g. a host that won't serve .glb) must not block installing the update
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(ASSETS.map(a => c.add(a)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('bomblast-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // revalidate with the server every time: the browser's own HTTP cache must never hand back an old build
  e.respondWith(fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(res => {
    if (res && res.ok) { const copy = res.clone(), key = req.mode === 'navigate' ? req.url.split(/[?#]/)[0] : req; caches.open(CACHE).then(c => c.put(key, copy)); }   // one saved page, whatever the invitation says
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true })));
});
