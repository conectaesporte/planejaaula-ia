(()=>{const box=document.getElementById('paInstall'),btn=document.getElementById('paInstallButton'),help=document.getElementById('paInstallHelp');let promptEvent;const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;const refresh=()=>{box.hidden=standalone()};refresh();window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();promptEvent=e;refresh()});window.addEventListener('appinstalled',()=>{promptEvent=null;box.hidden=true});btn.addEventListener('click',async()=>{if(promptEvent){const e=promptEvent;promptEvent=null;try{await e.prompt();await e.userChoice}catch{}refresh()}else{help.hidden=!help.hidden;help.textContent=/iPhone|iPad|iPod/.test(navigator.userAgent)?'No Safari, toque em Compartilhar e depois Adicionar à Tela de Início.':'No menu do navegador, procure Instalar aplicativo ou Adicionar à tela inicial. Se indisponível, continue usando o site.'}});if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(console.warn)})();

/* Beta 3.2.1 — connectivity and accessible menu state */
(()=>{
  const init=()=>{
    const status=document.createElement('div');
    status.id='paConnectionStatus';
    status.setAttribute('role','status');
    status.setAttribute('aria-live','polite');
    status.style.cssText='position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:1000;max-width:90vw;padding:8px 14px;border-radius:12px;background:#78350f;color:#fff;font:600 13px system-ui;text-align:center;pointer-events:none';
    document.body.append(status);
    const refresh=()=>{status.hidden=navigator.onLine;status.textContent=navigator.onLine?'':'Sem conexão — recursos online podem estar indisponíveis.'};
    window.addEventListener('online',refresh);
    window.addEventListener('offline',refresh);
    refresh();
    const menu=document.getElementById('menuUX');
    const quick=document.querySelector('#paMobileNav button:last-child');
    if(menu){
      const sync=()=>{const expanded=String(!document.body.classList.contains('menu-recolhido'));menu.setAttribute('aria-expanded',expanded);quick?.setAttribute('aria-expanded',expanded)};
      new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['class']});
      sync();
    }
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
