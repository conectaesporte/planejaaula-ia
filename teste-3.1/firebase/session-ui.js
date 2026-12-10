import {prepareAuth} from './auth.js';
export function mountSessionDialog(trigger){
 if(!trigger||trigger.dataset.sessionMounted)return;
 trigger.dataset.sessionMounted='true';
 const dialog=document.createElement('dialog');
 dialog.style.cssText='width:min(440px,calc(100% - 32px));max-height:85vh;overflow:auto;padding:24px;border:1px solid #94a3b8;border-radius:16px;background:Canvas;color:CanvasText';
 dialog.innerHTML='<h2 id="paSessionTitle">Minha conta Google</h2><p>Identificação experimental. Os materiais do painel continuam locais e não estão isolados por conta.</p><p role="status" aria-live="polite" data-status></p><p data-profile></p><button type="button" data-login disabled>Entrar com Google</button> <button type="button" data-logout hidden>Sair da conta</button> <button type="button" data-close>Fechar</button>';
 dialog.setAttribute('aria-labelledby','paSessionTitle');
 document.body.append(dialog);
 const find=k=>dialog.querySelector('[data-'+k+']');
 let api,user=null,busy=false,loading=false;
 function render(){
  find('profile').textContent=user?[user.displayName,user.email].filter(Boolean).join(' · '):'';
  find('login').hidden=!!user;find('login').disabled=!api||busy;
  find('logout').hidden=!user;find('logout').disabled=busy;
 }
 async function open(){
  if(!dialog.open)dialog.showModal();
  if(api||loading)return;
  loading=true;find('status').textContent='Preparando autenticação…';
  try{
   api=await prepareAuth({enabled:true});
   api.subscribe(value=>{user=value;find('status').textContent=user?'Conta conectada. Sincronização desativada.':'Nenhuma conta conectada.';render();},()=>{find('status').textContent='Não foi possível verificar a sessão.';});
  }catch{find('status').textContent='Autenticação indisponível. Feche e tente novamente.';}
  finally{loading=false;render();}
 }
 async function action(fn){
  if(!api||busy)return;busy=true;render();
  try{await fn();}catch{find('status').textContent='Não foi possível concluir. Verifique a conexão e a permissão de pop-ups.';}
  finally{busy=false;render();}
 }
 trigger.onclick=open;
 find('login').onclick=()=>action(()=>api.signIn());
 find('logout').onclick=()=>action(()=>api.signOut());
 find('close').onclick=()=>dialog.close();
 render();
}
