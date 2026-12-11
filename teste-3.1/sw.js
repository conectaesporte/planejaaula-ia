// Versioned, public static assets only. Never cache account or API responses.
const PREFIX='planejaaula-beta31-offline-';
const CACHE=PREFIX+'build-3.4.28';
const FILES=['./index.html','./offline.html','./manifest.webmanifest?v=3.4.28','./planejaaula-192.png','./planejaaula-512.png','./pwa.js','./styles/banco-questoes.css','./styles/design-premium.css?v=3.4.27','./styles/pwa.css?v=3.4.26','./modules/bncc-filtro.js','./modules/questoes-db.js','./modules/questoes-ia.js','./modules/questoes-importacao.js','./modules/questoes-ui.js','./modules/busca-geral.js','./modules/seletor.js','./modules/backup.js','./bncc-curricular-extraida.json','./bncc-educacao-fisica.json','./firebase/session-ui.js?v=3.4.26','./firebase/auth.js','./firebase/config.js','./firebase/account-storage.js','./firebase/legacy-import.js','./firebase/legacy-import-extra.js','./firebase/offline-queue.js','./firebase/cloud-storage.js','./firebase/conflicts.js','./firebase/usage-budget.js','./firebase/sync-coordinator.js'];
const url=p=>new URL(p,self.registration.scope).href;
const allowed=new Set(FILES.map(url));
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 await cache.addAll(FILES.map(p=>new Request(url(p),{cache:'reload'})));
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);
 await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
 const req=e.request;
 if(req.method!=='GET')return;
 const u=new URL(req.url);
 if(u.origin!==self.location.origin)return;
 if(req.mode==='navigate'&&(u.pathname===new URL(self.registration.scope).pathname||u.pathname===new URL(url('./index.html')).pathname)){
  e.respondWith((async()=>{const c=await caches.open(CACHE);return await c.match(url('./index.html'))||await fetch(req).catch(async()=>await c.match(url('./offline.html'))||Response.error());})());return;
 }
 if(!allowed.has(req.url))return;
 e.respondWith((async()=>{const c=await caches.open(CACHE);return await c.match(req)||fetch(req);})());
});
