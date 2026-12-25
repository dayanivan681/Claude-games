// Lets the list of games open offline. It looks after the list only: each game keeps its own copy with its own sw.js,
// and the list asks for all of them when it opens (see index.html).
const CACHE = 'claude-games-v1', HOME = new URL('./', location).href, PATIENCE = 3000;   // ms before opening the saved list
const FILES = ['./juegos.js', './manifest.webmanifest', './icons/icon-180.png', './icons/icon-192.png'];

self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE), add = f => cache.add(new Request(f, { cache: 'reload' }));
  await add('./'); const page = await (await cache.match('./')).text();
  const cards = [...page.matchAll(/<img src="([^"]+)"/g)].map(m => m[1]);      // the pictures of the games, read from the list
  await Promise.allSettled([...FILES, ...cards].map(add)); await self.skipWaiting();
})()));
self.addEventListener('activate', e => {
  // the games keep their copies in the same place: touch only the old ones of the list
  e.waitUntil(caches.keys().then(names => Promise.all(names.filter(n => n.startsWith('claude-games-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const { request } = e, url = request.url.split(/[?#]/)[0]; if (request.method !== 'GET' || !url.startsWith(HOME)) return;
  const path = url.slice(HOME.length);
  if (/^([^/]*|icons\/.+|[^/]+\/icons\/icon-192\.png)$/.test(path)) e.respondWith(freshOrSaved(request));
  // a game that is not on the device yet, and no connection: back to the list, which explains it
  else if (request.mode === 'navigate') e.respondWith(fetch(request).catch(() => Response.redirect(`${HOME}#sin-conexion`)));
});
async function freshOrSaved(request) {
  const cache = await caches.open(CACHE), saved = await cache.match(request, { ignoreSearch: true });
  const fresh = fetch(request.url, { cache: 'no-cache' }).then(res => { if (res.ok) cache.put(request, res.clone()); else if (saved) throw res.status; return res; });
  return saved ? Promise.race([fresh, new Promise(done => setTimeout(done, PATIENCE, saved))]).catch(() => saved) : fresh;
}
