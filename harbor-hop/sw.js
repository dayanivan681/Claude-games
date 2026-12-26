'use strict';
const name='harbor-hop-10';
const here=new URL('./',self.location.href);
const files=['./','./manifest.webmanifest','./icons/icon-180.png','./icons/icon-192.png','./icons/icon-512.png','./Harbor-Hop.html','../juegos.js'];
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(name);
 const page=await fetch('./',{cache:'reload'});
 if(!page.ok||!(await page.clone().text()).includes('Harbor Hop • Boston Storm Patrol'))throw new Error('Game unavailable');
 await cache.put('./',page);
 await cache.addAll(files.slice(1).map(path=>new Request(path,{cache:'reload'})));
 await self.skipWaiting()
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 const keys=await caches.keys();
 await Promise.all(keys.filter(k=>k.startsWith('harbor-hop-')&&k!==name).map(k=>caches.delete(k)));
 await self.clients.claim()
})()));
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==here.origin)return;
 let key=files.find(s=>url.pathname===new URL(s,here).pathname);
 if(url.pathname===here.pathname+'index.html')key='./';
 if(key)event.respondWith(caches.open(name).then(cache=>cache.match(key)).then(res=>res||fetch(req)))
});
