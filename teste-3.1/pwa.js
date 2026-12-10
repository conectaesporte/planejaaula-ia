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


/* Beta 3.2.2 — user-controlled update notice */
(()=>{
  if(!('serviceWorker' in navigator))return;
  const start=async()=>{
    try{
      const reg=await navigator.serviceWorker.ready;
      let notice;
      const show=()=>{
        if(!navigator.serviceWorker.controller||notice)return;
        notice=document.createElement('aside');
        notice.setAttribute('role','status');
        notice.style.cssText='position:fixed;right:12px;top:70px;z-index:1001;max-width:min(320px,calc(100vw - 24px));padding:14px;border:1px solid #cbd5e1;border-radius:12px;background:#fff;color:#172554;box-shadow:0 4px 18px #0002;font:14px system-ui';
        const msg=document.createElement('p');
        msg.textContent='Nova versão disponível. Salve seu trabalho e feche todas as abas e janelas do PlanejaAula antes de abrir novamente.';
        const dismiss=document.createElement('button');
        dismiss.type='button';dismiss.textContent='Entendi';dismiss.style.cssText='min-height:44px;padding:8px 16px;border:0;border-radius:8px;background:#4338ca;color:white';
        dismiss.onclick=()=>{notice.remove()};
        notice.append(msg,dismiss);document.body.append(notice);
      };
      const watch=worker=>{if(!worker)return;worker.addEventListener('statechange',()=>{if(worker.state==='installed')show()});if(worker.state==='installed')show()};
      if(reg.waiting)show();
      watch(reg.installing);
      reg.addEventListener('updatefound',()=>watch(reg.installing));
      const check=()=>{if(navigator.onLine)reg.update().catch(()=>{})};
      window.addEventListener('online',check);
      document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')check()});
      check();
    }catch(e){console.warn('Verificação de atualização indisponível',e)}
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();


/* Beta 3.2.3 — synchronize quick navigation with existing panels */
(()=>{
  const init=()=>{
    const nav=document.getElementById('paMobileNav');
    if(!nav)return;
    const buttons=Array.from(nav.querySelectorAll('button'));
    if(buttons.length!==5)return;
    const style=document.createElement('style');
    style.textContent='#paMobileNav button[aria-current="page"],#paMobileNav button[aria-pressed="true"]{background:#6366f122;color:var(--primary,#4f46e5);font-weight:700}';
    document.head.append(style);
    const dialog=document.getElementById('criarUX');
    buttons[2].setAttribute('aria-haspopup','dialog');
    const sync=()=>{
      const current=document.querySelector('.sidebar [data-nav][aria-current="page"]')?.dataset.nav;
      const library=document.getElementById('biblioteca');
      const index=current==='inicio'?0:current==='calendario'?3:current==='biblioteca'||(library&&!library.hidden&&['plano','avaliacao'].includes(current))?1:-1;
      buttons.forEach((b,i)=>{if(i===index)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
      buttons[2].setAttribute('aria-pressed',String(!!dialog?.open));
    };
    const observer=new MutationObserver(sync);
    const sidebar=document.querySelector('.sidebar');
    if(sidebar)observer.observe(sidebar,{subtree:true,attributes:true,attributeFilter:['aria-current']});
    for(const id of ['biblioteca','criarUX']){const el=document.getElementById(id);if(el)observer.observe(el,{attributes:true,attributeFilter:['hidden','open']})}
    sync();
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
