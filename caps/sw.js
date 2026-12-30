// Lets Caps be played offline. The network goes first, so a new version is picked up at once; without it, the
// copy saved on the device answers.
const CACHE = 'caps-v3';
const FILES = [
  './', './index.html', './style.css', './manifest.webmanifest',
  './js/main.js', './js/physics.js', './js/levels.js', './js/scene.js', './js/shop.js', './js/title.js', './js/hero.js', './js/caps-model.js',
  './js/kit.js', './js/fx.js', './js/glyphs.js', './js/sound.js', './js/keys.js', './js/tutorial.js', './js/look.js', './js/surface.js', './js/post.js',
  './vendor/three.module.min.js',
  './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png',
  '../juegos.js',      // the way back to the list of games
];
const PATIENCE = 3000;     // ms to wait for the page before opening the saved one
let savedUntil = 0;        // while this lasts every file comes from the device, so that two versions never mix

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(FILES.map(f => c.add(new Request(f, { cache: 'reload' }))))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // the other games keep their copies in the same place: touch only the old ones of this game
  e.waitUntil(caches.keys().then(names => Promise.all(names.filter(n => n.startsWith('caps-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method === 'GET' && new URL(e.request.url).origin === location.origin) e.respondWith(answer(e));
});
async function answer(event) {
  const { request } = event, cache = await caches.open(CACHE), saved = () => cache.match(request, { ignoreSearch: true });
  if (Date.now() < savedUntil) { const hit = await saved(); if (hit) return hit; }
  const fresh = fetch(request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(res => { if (res.ok) event.waitUntil(cache.put(request, res.clone())); return res; });
  const fallBack = async () => { const hit = await saved(); if (hit && request.mode === 'navigate') savedUntil = Date.now() + 20000; return hit; };
  if (request.mode !== 'navigate') return fresh.catch(async err => { const hit = await saved(); if (hit) return hit; throw err; });
  const tired = new Promise(done => setTimeout(done, PATIENCE)).then(fallBack).then(hit => hit || fresh);
  return Promise.race([fresh, tired]).catch(async err => { const hit = await fallBack(); if (hit) return hit; throw err; });
}
