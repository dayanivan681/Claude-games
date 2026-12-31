/* Guarda Papel en el aparato para abrirlo sin conexión. Con conexión, pide siempre lo último. */
const CAJA = 'papel-1', PACIENCIA = 3000;   // ms antes de abrir lo guardado
const ARCHIVOS = [
  './', 'papel.css', 'papel.js', 'manifest.webmanifest',
  'recursos/grano-tinta.png', 'recursos/grano-fibra.png',
  'recursos/icono-180.png', 'recursos/icono-192.png', 'recursos/icono-512.png',
];

self.addEventListener('install', e => e.waitUntil((async () => {
  const caja = await caches.open(CAJA);
  await caja.addAll(ARCHIVOS.map(a => new Request(a, { cache: 'reload' })));
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const nombre of await caches.keys()) if (/^papel-/.test(nombre) && nombre !== CAJA) await caches.delete(nombre);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  if (e.request.method === 'GET' && e.request.url.startsWith(self.registration.scope)) e.respondWith(responder(e.request));
});

async function responder(peticion) {
  const caja = await caches.open(CAJA), guardado = await caja.match(peticion, { ignoreSearch: true });
  const nuevo = fetch(peticion.url, { cache: 'no-cache' }).then(r => {
    if (r.ok) caja.put(peticion, r.clone());
    else if (guardado) throw r.status;
    return r;
  });
  if (!guardado) return nuevo;
  return Promise.race([nuevo, new Promise(listo => setTimeout(listo, PACIENCIA, guardado))]).catch(() => guardado);
}
