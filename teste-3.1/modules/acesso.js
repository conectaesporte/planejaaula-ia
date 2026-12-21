import {prepareAuth} from '../firebase/auth.js';
const $=id=>document.getElementById(id);
const base='https://planejaaula-api.helisondesouza13.workers.dev';
const labels={pending:'Pendente',approved:'Aprovado',suspended:'Suspenso'};
const actions={approve:'Aprovar',suspend:'Suspender',deny:'Recusar',restore:'Reativar'};
let auth,session,rows=[],history=[''],next='';
let sid='',timer,deadline=0;
function conceal(){
 clearTimeout(timer);deadline=0;sid='';rows=[];history=[''];next='';
 $('globalUsage').hidden=true; $('admin').hidden=$('events').hidden=true;
 $('rows').replaceChildren();$('events').replaceChildren();$('search').value=$('filter').value='';
}
function arm(){
 clearTimeout(timer);deadline=Date.now()+600000;
 timer=setTimeout(lockPanel,600000);
}
function lockPanel(){
 const prev=sid;session?.abort();session=new AbortController();conceal();
 $('gate').hidden=false;$('status').textContent='Painel bloqueado. Confirme sua identidade para abrir novamente.';
 document.querySelectorAll('button').forEach(b=>b.disabled=false);
 if(prev)call('/admin',{action:'lock',sid:prev},session.signal).catch(()=>{});
}
function reset(){
 conceal();$('gate').hidden=true;
 session?.abort();session=new AbortController();
 rows=[];history=[''];next='';$('rows').replaceChildren();$('search').value=$('filter').value='';
 $('admin').hidden=$('self').hidden=true;$('account').textContent='';$('title').textContent='Acesso à IA';
 $('status').textContent='';$('state').textContent='';
}
async function run(fn){
 const signal=session.signal;
 document.querySelectorAll('button').forEach(b=>b.disabled=true);
 $('status').textContent='Aguarde…';
 try{await fn(signal);if(!signal.aborted)$('status').textContent=''}
 catch(e){if(!signal.aborted){
   if(e.message==='conflict'){$('status').textContent='O cadastro mudou. Atualize a lista.';return}
   if(e.message==='LOCKED'){lockPanel();return}
   if(e.message==='RELOGIN'){$('status').textContent='Para cadastrar a chave, saia e entre novamente com o Google nos próximos cinco minutos.';return}
   if(e.message==='PROOF'||e.name==='NotAllowedError'){$('status').textContent='Identidade não confirmada. Nenhuma alteração foi aplicada.';return}
   if(e.message==='unsupported'){$('status').textContent='Abra em um navegador atualizado com suporte a chaves de acesso.';return}
   if(sid){lockPanel();return}
   $('rows').replaceChildren();rows=[];
   $('status').textContent=e.message==='conflict'?'O cadastro mudou. Atualize a lista.':'Não foi possível confirmar a operação. Atualize a página e confira sua conta.';
 }}
 finally{if(!signal.aborted)document.querySelectorAll('button').forEach(b=>b.disabled=false)}
}
async function call(route,data,signal){
 const token=await auth.generationToken();
 if(!token||signal.aborted)throw Error();
 const res=await fetch(base+route,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(route==='/admin'?{sid,...data}:data),signal,cache:'no-store',credentials:'omit',redirect:'error'});
 const value=await res.json();signal.throwIfAborted();
 if(!res.ok)throw Error(value.error||(res.status===409?'conflict':'error'));
 if(value.options){
   const pk=window.PublicKeyCredential;
   if(!pk?.parseCreationOptionsFromJSON||!pk.parseRequestOptionsFromJSON)throw Error('unsupported');
   const key=value.registration?
    await navigator.credentials.create({publicKey:pk.parseCreationOptionsFromJSON(value.options),signal}):
    await navigator.credentials.get({publicKey:pk.parseRequestOptionsFromJSON(value.options),signal});
   signal.throwIfAborted();
   if(!key?.toJSON)throw Error('unsupported');
   return call(route,{...data,proof:key.toJSON()},signal);
 }
 if(route==='/admin'&&data.action!=='lock'&&sid)arm();
 return value;
}
function add(parent,tag,text,cls=''){
 const el=document.createElement(tag);el.className=cls;el.textContent=text;parent.append(el);return el;
}
function render(){
 $('rows').replaceChildren();
 for(const row of rows){
   if(($('filter').value&&row.state!==$('filter').value)||!row.email.includes($('search').value.trim().toLowerCase()))continue;
   const card=add($('rows'),'article',''),id=add(card,'div','');
   add(id,'strong',row.email);
   add(id,'small','Atualizado em '+new Date(row.changed).toLocaleString('pt-BR'));
   add(card,'mark',labels[row.state],row.state);
   const usage=add(card,'div',row.used+' de 5 hoje');
   const bar=add(usage,'meter','');bar.max=5;bar.value=row.used;bar.setAttribute('aria-label','Gerações utilizadas');
   const buttons=add(card,'div','','line');
   for(const action of row.state==='pending'?['approve','deny']:row.state==='approved'?['suspend']:['restore']){
     const b=add(buttons,'button',actions[action],['approve','restore'].includes(action)?'primary':'warn');
     b.onclick=()=>{if(confirm(actions[action]+' o acesso à IA de '+row.email+'?'))run(async signal=>{
       await call('/admin',{action,uid:row.uid,version:row.version},signal);
       await load(signal);
     })};
   }
 }
}
async function load(signal,pages=history){
 const result=await call('/admin',{action:'list',cursor:pages.at(-1)},signal);
 const g=result.global;
 $('globalUsage').hidden=!g;
 if(g){
   $('totalUsage').textContent='Brasília: '+g.used+' de '+g.cap+' · Pacífico: '+g.providerUsed+' de '+g.cap;
   $('totalBar').value=g.cap-g.remaining;
   $('capacity').textContent=(g.remaining===0?'Limite atingido. ':g.remaining<=80?'Atenção ao consumo. ':'')+g.remaining+' gerações disponíveis para o conjunto de professores.';
   $('traffic').textContent='Janela de 61 segundos: '+g.minute+' de '+g.minuteCap+' · Na fila ou em verificação: '+g.queue+' · Atualizado às '+new Date().toLocaleTimeString('pt-BR');
 }
 history=pages;rows=result.rows;next=result.next;
 $('page').textContent='Página '+pages.length;$('back').hidden=pages.length===1;$('next').hidden=!next;
 $('admin').hidden=false;render();
}
async function view(signal,action='me'){
 const info=await call('/access',{action},signal);
 $('self').hidden=false;$('request').hidden=info.state!=='new';
 $('state').textContent={new:'Ao solicitar, você compartilha seu e-mail e identificador Google do Firebase com a administração do Rede Prof.',pending:'Solicitação enviada. Aguarde a aprovação.',approved:'Acesso aprovado. Você já pode gerar materiais.',suspended:'Acesso suspenso. Procure a administração.',changed:'A conta mudou. Procure a administração.'}[info.state];
 if(info.state==='approved')$('state').textContent+=' Meu consumo hoje: '+info.used+' de 5.';
 $('gate').hidden=!info.admin;
 if(info.admin){
   $('title').textContent='Painel administrativo';
   if(location.origin!=='https://planejaaula-ia.web.app'&&location.origin!=='http://localhost:8744'){
     $('unlock').textContent='Abrir no endereço administrativo';
     $('unlock').onclick=()=>location.assign('https://planejaaula-ia.web.app/acesso.html');
   }
 }
}
$('unlock').onclick=()=>run(async signal=>{
 const result=await call('/admin',{action:'open'},signal);
 if(!result.sid)throw Error('LOCKED');
 sid=result.sid;arm();$('gate').hidden=true;await load(signal);
});
$('lock').onclick=lockPanel;
$('historyButton').onclick=()=>run(async signal=>{
 const box=$('events');
 if(!box.hidden){box.hidden=true;box.replaceChildren();return}
 const {events}=await call('/admin',{action:'audit'},signal);
 box.replaceChildren();add(box,'h3','Últimas 50 ações');
 const names={register:'Chave cadastrada',open:'Painel aberto',lock:'Painel bloqueado',approve:'Acesso aprovado',deny:'Pedido recusado',suspend:'Acesso suspenso',restore:'Acesso reativado'};
 for(const event of events){
   const row=add(box,'article','');add(row,'strong',names[event.action]);add(row,'span',event.target).style.overflowWrap='anywhere';add(row,'small',new Date(event.at).toLocaleString('pt-BR'));
 }
 box.hidden=false;
});
document.addEventListener('visibilitychange',()=>{if(sid&&Date.now()>=deadline)lockPanel()});
$('login').onclick=()=>run(()=>auth.signIn());
$('logout').onclick=()=>run(async signal=>{
 if(sid)try{await call('/admin',{action:'lock'},signal)}catch{}finally{conceal()}
 await auth.signOut();
});
$('request').onclick=()=>run(signal=>view(signal,'request'));
$('search').oninput=$('filter').onchange=render;
$('refresh').onclick=()=>run(signal=>load(signal));
$('next').onclick=()=>run(signal=>load(signal,[...history,next]));
$('back').onclick=()=>run(signal=>load(signal,history.slice(0,-1)));
window.addEventListener('pagehide',reset);
window.addEventListener('focus',()=>{if(sid&&Date.now()>=deadline)lockPanel()});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
function failed(){reset();$('status').textContent='Falha na conexão com o Google. Recarregue a página.'}
try{
 auth=await prepareAuth({enabled:true});
 auth.subscribe(user=>{
   reset();$('login').hidden=!!user;$('logout').hidden=!user;
   document.querySelectorAll('button').forEach(b=>b.disabled=false);
   if(!user){$('status').textContent='Entre com sua conta Google para continuar.';return}
   $('account').textContent=user.email;run(signal=>view(signal));
 },failed);
}catch{failed()}
