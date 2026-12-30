(()=>{const box=document.getElementById('paInstall'),btn=document.getElementById('paInstallButton'),help=document.getElementById('paInstallHelp');let promptEvent;const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;const refresh=()=>{box.hidden=standalone()};refresh();window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();promptEvent=e;refresh()});window.addEventListener('appinstalled',()=>{promptEvent=null;box.hidden=true});btn.addEventListener('click',async()=>{if(promptEvent){const e=promptEvent;promptEvent=null;try{await e.prompt();await e.userChoice}catch{}refresh()}else{help.hidden=!help.hidden;help.textContent=/iPhone|iPad|iPod/.test(navigator.userAgent)?'No Safari, toque em Compartilhar e depois Adicionar à Tela de Início.':'No menu do navegador, procure Instalar aplicativo ou Adicionar à tela inicial. Se indisponível, continue usando o site.'}});if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(console.warn)})();

/* Beta 3.2.1 — connectivity and accessible menu state */
(()=>{
  const init=()=>{
    const status=document.createElement('div');
    status.id='paConnectionStatus';
    status.setAttribute('role','status');
    status.setAttribute('aria-live','polite');
    status.style.cssText='width:100%;max-width:900px;margin:0 auto 12px;padding:10px;border-radius:12px;background:#78350f;color:#fff;font:600 13px system-ui;text-align:center;overflow-wrap:anywhere';
    document.getElementById('paMain').prepend(status);
    const refresh=()=>{status.hidden=navigator.onLine;status.textContent=navigator.onLine?'':'Sem conexão — recursos online podem estar indisponíveis.'};
    window.addEventListener('online',refresh);
    window.addEventListener('offline',refresh);
    refresh();

  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();


/* Clean obsolete pre-build caches once the new worker controls the page.
   Old in-flight requests can recreate them after activation. */
(()=>{
 if(!('serviceWorker' in navigator))return;
 // A retiring worker can finish an in-flight fetch and recreate a pre-build
 // cache after activation. Repeat a bounded cleanup during the transition.
 // Only this app's legacy static cache names are ever eligible.
 let cleanupTimers=[];
 const cleanup=()=>{
  const worker=navigator.serviceWorker.controller;if(!worker)return;
  // Só limpe diretamente após confirmação do worker ativo: uma página antiga
  // ainda pode estar usando o cache legado durante a atualização.
  const canal=new MessageChannel();
  const timer=setTimeout(()=>canal.port1.close(),2000);
  canal.port1.onmessage=async e=>{
   clearTimeout(timer);canal.port1.close();
   const versao=document.querySelector('.version')?.textContent.trim().match(/^BETA (\d+\.\d+\.\d+)$/)?.[1];
   if(!versao||worker!==navigator.serviceWorker.controller||e.data?.cache!=='planejaaula-beta31-offline-build-'+versao)return;
   try{for(const key of await caches.keys())if(/^planejaaula-beta31-offline-v\d+$/.test(key))await caches.delete(key);}catch{}
  };
  worker.postMessage({type:'PA_PRUNE_LEGACY'},[canal.port2]);
 };
 const schedule=()=>{
  cleanupTimers.forEach(clearTimeout);
  cleanup();
  cleanupTimers=[250,500,1000,1500,2000,3000,4000,5000,6500,8000].map(delay=>setTimeout(cleanup,delay));
 };
 navigator.serviceWorker.addEventListener('controllerchange',schedule);
 window.addEventListener('pageshow',schedule);
 window.addEventListener('load',schedule,{once:true});
 navigator.serviceWorker.ready.then(schedule).catch(()=>{});
})();

/* Keep the loaded build visible and give the teacher a manual update check. */
(()=>{
  const start=()=>{
    const button=document.getElementById('paVersionCheck');
    if(!button)return;
    let notice,msg,apply,dismiss,reg,atualizando=false,checking=false,adiado=false;
    const version=document.querySelector('.version')?.textContent.trim().match(/^BETA (\d+\.\d+\.\d+)$/)?.[1];
    const render=(text,ready=false,scroll=false)=>{
      if(!notice){
        notice=document.createElement('aside');
        notice.setAttribute('role','region');
        notice.setAttribute('aria-label','Atualização da RedeProf');
        notice.id='paUpdateNotice';
        notice.style.cssText='width:100%;max-width:900px;margin:0 auto 12px;padding:12px;border:1px solid var(--border,#cbd5e1);border-radius:12px;background:var(--surface,#fff);color:var(--dark,#172554);font:14px system-ui;overflow-wrap:anywhere';
        msg=document.createElement('p');msg.setAttribute('role','status');
        apply=document.createElement('button');apply.type='button';apply.className='primary';apply.textContent='Atualizar agora';
        dismiss=document.createElement('button');dismiss.type='button';dismiss.className='secondary';
        const actions=document.createElement('div');actions.className='actions';actions.append(apply,dismiss);
        notice.append(msg,actions);document.getElementById('paMain').prepend(notice);
        dismiss.onclick=()=>{adiado=true;notice.remove();notice=null;};
        apply.onclick=()=>{
          const worker=reg?.waiting;
          if(!worker){render('A atualização pode já ter sido aplicada. Salve o trabalho e feche e reabra o RedeProf.');return;}
          atualizando=true;apply.disabled=true;dismiss.disabled=true;
          msg.textContent='Atualizando o RedeProf…';worker.postMessage({type:'PA_APPLY_UPDATE'});
          setTimeout(()=>{if(!atualizando)return;atualizando=false;apply.disabled=false;dismiss.disabled=false;msg.textContent='A atualização está demorando. Salve seu trabalho, feche todas as janelas do RedeProf e reabra.';},12000);
        };
      }
      msg.textContent=text;apply.hidden=!ready;apply.disabled=atualizando;dismiss.disabled=atualizando;dismiss.textContent=ready?'Mais tarde':'Fechar';
      if(scroll)notice.scrollIntoView({block:'nearest'});
    };
    const show=(manual=false)=>{
      if(atualizando||!reg?.waiting||(!manual&&adiado))return false;
      render('Uma nova versão do RedeProf está pronta. Salve o que estiver editando antes de atualizar.',true,manual);
      return true;
    };
    if(!('serviceWorker' in navigator)){
      button.onclick=()=>render('A verificação de atualizações não está disponível neste navegador.',false,true);
      return;
    }
    navigator.serviceWorker.addEventListener('controllerchange',()=>{if(atualizando)location.reload();});
    const watch=worker=>{if(!worker)return;worker.addEventListener('statechange',()=>{if(worker.state==='installed')show()});if(worker.state==='installed')show()};
    const attach=r=>{
      if(!r||r===reg)return;
      reg=r;watch(reg.installing);reg.addEventListener('updatefound',()=>watch(reg.installing));show();
    };
    const check=()=>{if(navigator.onLine&&reg)reg.update().then(()=>show()).catch(()=>{})};
    navigator.serviceWorker.ready.then(r=>{attach(r);check()}).catch(()=>{});
    window.addEventListener('online',check);
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')check()});
    button.onclick=async()=>{
      if(atualizando||checking)return;
      adiado=false;
      if(show(true))return;
      if(!navigator.onLine){render('Sem internet. Você está usando a versão BETA '+version+'. Conecte-se para verificar atualizações.',false,true);return;}
      checking=true;render('Verificando atualizações…',false,true);
      try{
        attach(await navigator.serviceWorker.getRegistration());
        if(!reg){if(!adiado)render('O aplicativo ainda está preparando a atualização. Tente novamente em instantes.');return;}
        await reg.update();
        if(adiado||show(true))return;
        const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),5000);
        let published;
        try{const res=await fetch('./release.json',{cache:'no-store',signal:ctrl.signal});if(res.ok)published=(await res.json()).version;}finally{clearTimeout(timer);}
        if(adiado||show(true))return;
        if(reg.installing)render('Uma atualização está sendo preparada. Aguarde alguns instantes e toque na versão novamente.');
        else if(published===version)render('Você está usando a versão mais recente: BETA '+version+'.');
        else if(/^\d+\.\d+\.\d+$/.test(published||''))render('Versão neste dispositivo: BETA '+version+'. Versão publicada: BETA '+published+'. Salve o trabalho, feche todas as janelas do RedeProf e reabra para concluir a atualização.');
        else render('Não foi possível confirmar a versão publicada. Tente novamente mais tarde.');
      }catch{if(!adiado&&!show(true))render('Não foi possível verificar atualizações. Confira a conexão e tente novamente.');}
      finally{checking=false;}
    };
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();

// Navigation shared by the desktop sidebar and the mobile menu.
(()=>{
  const init=()=>{
    const sidebar=document.getElementById('paSidebar');
    const menu=document.getElementById('paMobileMenu');
    const header=document.getElementById('menuUX');
    const quick=document.getElementById('paMobileNav');
    const mobile=matchMedia('(max-width:700px)');
    const links=menu.querySelector('[data-menu-links]');
    const menuButton=quick.querySelector('[data-mobile-menu]');
    const [home,library,create,calendar]=quick.querySelectorAll('button');
    const createDialog=document.getElementById('criarUX');
    const copies=[];
    const desktopNav=sidebar.querySelector('nav');
    const sources=new Map([...sidebar.querySelectorAll('button')].map(source=>{
      const key=source.dataset.nav||(source.id==='paGoogleSession'?'google':source.classList.contains('primary')?'criar':'ajuda');return [key,source];
    }));
    const settings=['google','perfil','backup','preferencias','atelie','programaBeta','ajuda'];
    const material=['rpCriacao','criar','biblioteca','plano','avaliacao','banco','livro'];
    const sectionsFor=mode=>mode==='ia'?[
      ['Estúdio de criação',['rpCriacao','criar','assistenteProfessor','banco','livro']],
      ['Biblioteca',['biblioteca','plano','avaliacao']],
      ['Gestão e planejamento',['inicio','turmas','calendario','rpLetivo']],
      ['Recursos',['descobrir']],['Conta e configurações',settings]
    ]:[
      ['Rotina pedagógica',['inicio','turmas','calendario','rpLetivo','assistenteProfessor']],
      ['Materiais e criação',material],['Recursos',['descobrir']],['Conta e configurações',settings]
    ];
    let lastMode='';
    function rebuild(mode){
      if(lastMode===mode)return;lastMode=mode;copies.length=0;links.replaceChildren();desktopNav.replaceChildren();
      for(const [title,keys] of sectionsFor(mode)){
        const caption=document.createElement('span');caption.className='nav-caption rp-nav-group';caption.textContent=title;desktopNav.append(caption);
        const section=document.createElement('section');section.className='pa-menu-section';const heading=document.createElement('h3');heading.textContent=title;section.append(heading);const grid=document.createElement('div');grid.className='pa-menu-grid';
        for(const key of keys){const source=sources.get(key);if(!source)continue;if(key!=='criar')desktopNav.append(source);
          const originalLabel=source.getAttribute('aria-label')||source.textContent.trim();source.setAttribute('aria-label',originalLabel);
          const button=document.createElement('button');button.type='button';button.className=key==='criar'?'primary':'secondary';const icon=source.querySelector('svg');if(icon)button.append(icon.cloneNode(true));
          const label=document.createElement('span');label.textContent=key==='google'?'Conta Google':key==='calendario'?'Calendário':originalLabel;button.append(label);
          if(source.hasAttribute('aria-haspopup'))button.setAttribute('aria-haspopup',source.getAttribute('aria-haspopup'));
          button.addEventListener('click',()=>{menu.close();source.click()});grid.append(button);copies.push({source,button});
        }
        section.append(grid);links.append(section);
      }
    }
    function sync(){
      const route=document.documentElement.dataset.currentPage;
      const inLibrary=!document.getElementById('biblioteca').hidden;
      const workspace=document.documentElement.dataset.rpWorkspace;
      rebuild(workspace==='ia'?'ia':'gestao');
      const quickActive=route==='inicio'?home:route==='calendario'?calendar:
        route==='biblioteca'||(inLibrary&&['plano','avaliacao'].includes(route))?library:
        (workspace==='gestao'&&route==='turmas')||(workspace==='ia'&&route==='rpCriacao')?create:null;
      for(const button of [home,library,create,calendar]){
        if(button===quickActive)button.setAttribute('aria-current','page');
        else button.removeAttribute('aria-current');
      }
      for(const {source,button} of copies){
        if(source.dataset.nav&&source.dataset.nav===route)button.setAttribute('aria-current','page');
        else button.removeAttribute('aria-current');
      }
      header.setAttribute('aria-controls',mobile.matches?menu.id:sidebar.id);
      if(mobile.matches)header.setAttribute('aria-haspopup','dialog');
      else header.removeAttribute('aria-haspopup');
      header.setAttribute('aria-expanded',String(mobile.matches?menu.open:!document.body.classList.contains('menu-recolhido')));
      menuButton.setAttribute('aria-expanded',String(menu.open));
    }
    function openMenu(){
      if(!menu.open)menu.showModal();
      sync();
    }
    header.addEventListener('click',()=>{
      if(mobile.matches)openMenu();
      else{document.body.classList.toggle('menu-recolhido');sync();}
    });
    menuButton.addEventListener('click',openMenu);
    menu.querySelector('[data-menu-close]').addEventListener('click',()=>menu.close());
    menu.addEventListener('close',sync);
    mobile.addEventListener('change',()=>{if(!mobile.matches&&menu.open)menu.close();sync();});
    const observer=new MutationObserver(sync);
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-current-page','data-rp-workspace']});
    observer.observe(document.getElementById('biblioteca'),{attributes:true,attributeFilter:['hidden']});
    observer.observe(createDialog,{attributes:true,attributeFilter:['open']});
    document.querySelector('.pa-skip').addEventListener('click',event=>{
      event.preventDefault();document.getElementById('paMain').focus();
    });
    sync();
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();


// Keep editor actions above the visible edge when a mobile keyboard opens.
(()=>{
  const viewport=window.visualViewport;
  if(!viewport)return;
  const root=document.documentElement;
  const mobile=matchMedia('(max-width:700px)');
  function sync(){
    const compact=mobile.matches&&(viewport.height<250||viewport.scale>1.05);
    root.toggleAttribute('data-pa-compact-viewport',compact);
    const inset=mobile.matches&&!compact
      ? Math.max(0,Math.round(root.clientHeight-viewport.height-viewport.offsetTop))
      : 0;
    root.style.setProperty('--pa-keyboard-inset',inset+'px');
  }
  viewport.addEventListener('resize',sync);
  viewport.addEventListener('scroll',sync);
  mobile.addEventListener('change',sync);
  sync();
})();
