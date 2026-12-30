// Versioned, public static assets only. Never cache account or API responses.
const PREFIX='planejaaula-beta31-offline-';
const CACHE=PREFIX+'build-5.2.1';
const FILES=['./modules/planejamento-letivo.js?v=5.2.1','./modules/ia-sessao.js?v=5.2.1','./index.html','./offline.html','./oportunidades.json','./modules/descobrir.js?v=4.7.4','./direitos-autorais.html','./styles/descobrir.css','./manifest.webmanifest?v=4.6.6','./redeprof-192.png?v=4.6.6','./pipa-assistente-v2.webp','./redeprof-512.png?v=4.6.6','./pwa.js?v=5.2.1','./modules/programa-beta.js?v=4.9.0','./modules/pipa-guia.js?v=4.9.2','./styles/banco-questoes.css','./styles/design-premium.css?v=3.4.50','./styles/pwa.css?v=3.4.26','./modules/workspace-data.js?v=4.7.4','./modules/legacy-migration.js?v=4.7.4','./modules/bncc-filtro.js?v=4.9.5','./modules/qualidade-pedagogica.js?v=4.9.7','./modules/pipa-dialogo.js?v=5.2.1','./modules/pipa-memoria.js?v=4.8.5','./modules/questoes-db.js','./modules/questoes-ia.js','./modules/questoes-importacao.js','./modules/questoes-ui.js?v=5.2.1','./modules/busca-geral.js?v=4.7.4','./modules/seletor.js','./modules/backup.js?v=5.2.1','./modules/backup-drafts.js','./modules/backup-workspace.js','./bncc-curricular-extraida.json','./bncc-educacao-fisica.json','./firebase/session-ui.js?v=4.8.3','./firebase/auth.js','./firebase/config.js','./firebase/account-storage.js','./firebase/legacy-import.js','./firebase/legacy-import-extra.js','./firebase/offline-queue.js','./firebase/cloud-storage.js','./firebase/conflicts.js','./firebase/usage-budget.js','./firebase/sync-coordinator.js'];
const url=p=>new URL(p,self.registration.scope).href;
const allowed=new Set(FILES.map(url));
// A legacy worker can finish an in-flight request after activation and recreate
// its old cache. Prune only pre-build cache names on subsequent shell visits;
// never delete a build cache that might belong to a waiting update.
async function pruneLegacyCaches(){
 for(const key of await caches.keys())if(key.startsWith(PREFIX)&&/^v\d+$/.test(key.slice(PREFIX.length)))await caches.delete(key);
}
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 await cache.addAll(FILES.map(p=>new Request(url(p),{cache:'reload'})));
})()));
self.addEventListener('message',e=>{
 if(e.data?.type==='PA_APPLY_UPDATE')e.waitUntil(self.skipWaiting());
 if(e.data?.type==='PA_PRUNE_LEGACY')e.waitUntil((async()=>{await pruneLegacyCaches();e.ports?.[0]?.postMessage({cache:CACHE});})());
});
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
  // Serve the shell from the active worker's own build. A fresh network shell
  // may belong to the waiting worker and request incompatible modules.
  e.respondWith((async()=>{await pruneLegacyCaches().catch(()=>{});const c=await caches.open(CACHE),shell=await c.match(url('./index.html'));if(shell)return shell;try{const response=await fetch(req,{cache:'no-cache'});if(response.ok)return response;}catch{}return await c.match(url('./offline.html'))||Response.error();})());return;
 }
 if(u.pathname===new URL(url('./oportunidades.json')).pathname){
  e.respondWith((async()=>{
   const cache=await caches.open(CACHE);
   try{
    const response=await fetch(req);
    if(response.ok){await cache.put(url('./oportunidades.json'),response.clone());return response;}
   }catch{}
   return await cache.match(url('./oportunidades.json'))||Response.error();
  })());return;
 }
 if(!allowed.has(req.url))return;
 e.respondWith((async()=>{await pruneLegacyCaches().catch(()=>{});const c=await caches.open(CACHE);return await c.match(req)||fetch(req);})());
});
