import {prepareAuth} from './auth.js';
import {createAccountStorage} from './account-storage.js';
export function mountSessionDialog(trigger){
 if(!trigger||trigger.dataset.sessionMounted)return;
 trigger.dataset.sessionMounted='true';
 const dialog=document.createElement('dialog');
 dialog.style.cssText='width:min(440px,calc(100% - 32px));max-height:85vh;overflow:auto;padding:24px;border:1px solid #94a3b8;border-radius:16px;background:Canvas;color:CanvasText';
 dialog.innerHTML='<h2 id="paSessionTitle">Minha conta Google</h2><p>Identificação experimental. Os materiais do painel continuam locais e não estão isolados por conta.</p><p role="status" aria-live="polite" data-status></p><p data-profile></p><section data-library hidden><h3>Minha biblioteca individual</h3><p>Cópias locais desta conta. Não substituem a biblioteca principal.</p><button type="button" data-copy>Copiar materiais da biblioteca atual</button><p data-library-status role="status"></p><ul data-records></ul></section><button type="button" data-login disabled>Entrar com Google</button> <button type="button" data-logout hidden>Sair da conta</button> <button type="button" data-close>Fechar</button>';
 dialog.setAttribute('aria-labelledby','paSessionTitle');
 document.body.append(dialog);
 const find=k=>dialog.querySelector('[data-'+k+']');
 let api,user=null,busy=false,loading=false,account=null;
 function library(){
  find("library").hidden=!account;find("records").replaceChildren();find("copy").disabled=busy;
  if(!account)return;
  try{const records=account.list("materials");find("library-status").textContent=records.length+" materiais nesta conta.";for(const record of records){const li=document.createElement("li");li.textContent=String(record.titulo||record.title||record.nome||record.id);find("records").append(li);}}catch{find("library-status").textContent="Não foi possível ler os materiais locais.";}
 }
 function changeUser(value){account?.close();account=null;user=value;find("records").replaceChildren();if(value)account=createAccountStorage({uid:value.uid});}

 function render(){
  find('profile').textContent=user?[user.displayName,user.email].filter(Boolean).join(' · '):'';
  find('login').hidden=!!user;find('login').disabled=!api||busy;
  find('logout').hidden=!user;find('logout').disabled=busy;library();
 }
 async function open(){
  if(!dialog.open)dialog.showModal();
  if(api||loading)return;
  loading=true;find('status').textContent='Preparando autenticação…';
  try{
   api=await prepareAuth({enabled:true});
   api.subscribe(value=>{changeUser(value);find('status').textContent=user?'Conta conectada. Sincronização desativada.':'Nenhuma conta conectada.';render();},()=>{find('status').textContent='Não foi possível verificar a sessão.';});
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
 find('copy').onclick=()=>action(async()=>{
  const target=account;if(!target)return;
  if(!navigator.locks)throw Error('Bloqueio indisponível');
  const key='planejaaula-teste212-biblioteca-v1';
  const raw=localStorage.getItem(key),records=JSON.parse(raw??'[]');
  if(!Array.isArray(records))throw Error('Biblioteca inválida');
  if(!confirm('Confirma que os materiais desta biblioteca pertencem a você e deseja copiá-los para sua conta?'))return;
  await navigator.locks.request('planejaaula-local-import',()=>{
   if(account!==target||localStorage.getItem(key)!==raw)throw Error('Origem ou sessão alterada');
   const ids=new Set(target.list('materials').map(r=>r.id));
   for(const record of records){
    if(!record||!['string','number'].includes(typeof record.id)||!String(record.id).trim())continue;
    const id=String(record.id);if(ids.has(id))continue;
    target.put('materials',{...record,id});ids.add(id);
   }
  });
  find('status').textContent='Cópias locais atualizadas. Originais preservados.';
 });
 find('close').onclick=()=>dialog.close();
 render();
}
