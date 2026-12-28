import {prepareAuth} from '../firebase/auth.js';
const $=id=>document.getElementById(id);
const base='https://planejaaula-api.helisondesouza13.workers.dev';
const labels={pending:'Pendente',approved:'Aprovado',suspended:'Suspenso'};
const actions={approve:'Aprovar',suspend:'Suspender',deny:'Recusar',restore:'Reativar'};
let auth,session,rows=[],history=[''],next='';
let sid='',timer,deadline=0,betaRows=[],betaReady=false;
const adminViews={overview:'adminOverview',teachers:'adminTeachers',beta:'betaAdmin'};
function selectAdminView(view){
 if(!Object.hasOwn(adminViews,view))return;
 for(const [key,id] of Object.entries(adminViews))$(id).hidden=key!==view;
 for(const b of document.querySelectorAll('[data-admin-view]'))b.setAttribute('aria-pressed',String(b.dataset.adminView===view));
 if(view!=='overview'){$('events').hidden=true;$('events').replaceChildren();$('historyButton').setAttribute('aria-expanded','false');}
}
for(const b of document.querySelectorAll('[data-admin-view]'))b.addEventListener('click',()=>{if(sid&&!$('admin').hidden)selectAdminView(b.dataset.adminView);});
function conceal(){
 clearTimeout(timer);deadline=0;sid='';rows=[];history=[''];next='';
 $('globalUsage').hidden=true;$('globalUnavailable').hidden=true; $('admin').hidden=$('events').hidden=true;selectAdminView('overview');$('historyButton').setAttribute('aria-expanded','false');
 for(const id of ['totalUsage','capacity','traffic','page'])$(id).textContent='';$('totalBar').value=0;
 betaRows=[];betaReady=false;$('betaRows').replaceChildren();$('betaSummary').textContent='';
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
 $('betaSelf').hidden=$('betaForm').hidden=true;$('betaForm').reset();$('betaState').textContent=$('betaFeedbackStatus').textContent=$('betaReportCount').textContent='';$('betaDelete').hidden=true;$('betaPrivacy').open=false;
 $('admin').hidden=$('self').hidden=true;$('account').textContent='';$('title').textContent='Acesso à IA';
 $('status').textContent='';$('state').textContent='';$('selfAttempts').replaceChildren();
}
async function run(fn){
 const signal=session.signal;
 document.querySelectorAll('button').forEach(b=>b.disabled=true);
 $('status').textContent='Aguarde…';
 try{await fn(signal);if(!signal.aborted)$('status').textContent=''}
 catch(e){if(!signal.aborted){
   if(['CONFLICT','PILOT_FULL'].includes(e.message)){$('status').textContent=e.message==='PILOT_FULL'?'As 10 vagas da Beta já foram preenchidas.':'O cadastro mudou. Atualize a lista.';return}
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
const statusTentativa={reserved:'Resultado ainda não confirmado',succeeded:'Concluída',failed:'Falha na geração',not_sent:'Interrompida antes do Gemini',unconfirmed:'Resultado não confirmado'};
function renderTentativas(root,info,compact=false){
 if(!Array.isArray(info.attempts)||!Number.isInteger(info.untracked))return; // API anterior
 const box=add(root,'div','','');if(!compact)add(box,'strong','Tentativas de hoje');
 if(info.untracked>0)add(box,'small',info.untracked+' uso(s) sem histórico detalhado.');
 const list=add(box,'ul','');
 for(const item of info.attempts){
   if(!Number.isSafeInteger(item.at)||!Number.isFinite(new Date(item.at).getTime())||!Object.hasOwn(statusTentativa,item.status))continue;
   const hora=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(new Date(item.at));
   add(list,'li',hora+' — '+statusTentativa[item.status]);
 }
 if(!info.attempts.length&&!info.untracked)add(box,'small','Nenhuma tentativa registrada hoje.');
}
function render(){
 $('rows').replaceChildren();
 for(const row of rows){
   if(($('filter').value&&row.state!==$('filter').value)||!row.email.includes($('search').value.trim().toLowerCase()))continue;
   const card=add($('rows'),'article',''),id=add(card,'div','');
   add(id,'strong',row.email);
   add(id,'small','Atualizado em '+new Date(row.changed).toLocaleString('pt-BR'));
   add(card,'mark',labels[row.state],row.state);
   const usage=add(card,'div',row.used+' de 5 hoje','admin-usage');
   const bar=add(usage,'meter','');bar.max=5;bar.value=row.used;bar.setAttribute('aria-label','Gerações utilizadas');
   if(Array.isArray(row.attempts)&&Number.isInteger(row.untracked)){const attempts=add(usage,'details','');add(attempts,'summary','Tentativas de hoje');renderTentativas(attempts,row,true);}
   const actionPanel=add(card,'details','','admin-person-actions');add(actionPanel,'summary','Gerenciar acesso e participação');const buttons=add(actionPanel,'div','','line');
   if(betaReady&&!betaRows.some(p=>p.uid===row.uid)&&betaRows.length<10){
     const b=add(buttons,'button','Incluir na Beta');
     b.onclick=()=>{if(confirm('Incluir '+row.email+' no programa de 30 dias? Isso não altera a autorização da IA.'))run(async signal=>{
       await call('/admin',{action:'beta-enroll',uid:row.uid,version:row.version},signal);
       await load(signal);
     })};
   }
   for(const action of row.state==='pending'?['approve','deny']:row.state==='approved'?['suspend']:['restore']){
     const b=add(buttons,'button',actions[action],['approve','restore'].includes(action)?'primary':'warn');
     b.onclick=()=>{if(confirm(actions[action]+' o acesso à IA de '+row.email+'?'))run(async signal=>{
       await call('/admin',{action,uid:row.uid,version:row.version},signal);
       await load(signal);
     })};
   }
 }
}
async function loadBeta(signal){
 const box=$('betaRows');box.replaceChildren();betaRows=[];betaReady=false;
 $('betaSummary').textContent='Carregando participantes…';
 let result;
 try{result=await call('/admin',{action:'beta-list'},signal)}
 catch(e){if(signal.aborted)throw e;if(e.message==='LOCKED')throw e;$('betaSummary').textContent='Central Beta indisponível. O controle de IA continua separado.';return}
 betaRows=result.rows;betaReady=true;
 const reports=betaRows.flatMap(p=>p.reports),rated=reports.filter(r=>r.rating!==null);
 $('betaSummary').textContent=betaRows.length+' de '+result.limit+' vagas preenchidas · '+betaRows.filter(p=>p.state==='active').length+' ativos · '+reports.length+' relatos'+(rated.length?' · Avaliação média: '+(rated.reduce((n,r)=>n+r.rating,0)/rated.length).toFixed(1).replace('.',',')+'/5 ('+rated.length+' avaliações)':'');
 for(const p of betaRows){
   const el=add(box,'article','');
   add(el,'strong',p.email);
   add(el,'small',({active:'Participando',ended:'Encerrado',expired:'Período concluído'})[p.state]+' · Até '+new Date(p.until).toLocaleDateString('pt-BR')+' · IA: '+(labels[p.aiState]||'Conta alterada'));
   if(p.state==='active'){
     const b=add(el,'button','Encerrar participação','warn');
     b.onclick=()=>{if(confirm('Encerrar a participação deste professor? O acesso à IA não será alterado.'))run(async s=>{await call('/admin',{action:'beta-end',uid:p.uid,version:p.version},s);await load(s)})};
   }
   if(p.reports.length){
     const del=add(el,'button','Apagar relatos','warn');
     del.onclick=()=>{if(confirm('Apagar todos os relatos de '+p.email+' da base ativa? A participação e o acesso à IA serão mantidos.'))run(async s=>{await call('/admin',{action:'beta-delete-admin',uid:p.uid,version:p.version},s);await load(s);$('betaSummary').textContent+=' · Exclusão concluída.'})};
   }
   const detail=add(el,'details','');add(detail,'summary',p.reports.length+' relato(s)');
   for(const r of p.reports){
     add(detail,'small',new Date(r.at).toLocaleString('pt-BR')+' · '+r.type+(r.rating===null?'':' · '+r.rating+'/5'));
     add(detail,'p',r.message);
   }
 }
}
async function load(signal,pages=history){
 const result=await call('/admin',{action:'list',cursor:pages.at(-1)},signal);
 const g=result.global;
 $('globalUsage').hidden=!g;$('globalUnavailable').hidden=!!g;
 if(g){
   $('totalUsage').textContent='Brasília: '+g.used+' de '+g.cap+' · Pacífico: '+g.providerUsed+' de '+g.cap;
   $('totalBar').value=g.cap-g.remaining;
   $('capacity').textContent=(g.remaining===0?'Limite atingido. ':g.remaining<=80?'Atenção ao consumo. ':'')+g.remaining+' gerações disponíveis para o conjunto de professores.';
   $('traffic').textContent='Janela de 61 segundos: '+g.minute+' de '+g.minuteCap+' · Na fila ou em verificação: '+g.queue+' · Atualizado às '+new Date().toLocaleTimeString('pt-BR');
 }
 history=pages;rows=result.rows;next=result.next;
 $('page').textContent='Página '+pages.length;$('back').hidden=pages.length===1;$('next').hidden=!next;
 $('admin').hidden=false;await loadBeta(signal);render();
}
function showReportCount(count){
 $('betaReportCount').textContent=Number.isInteger(count)?count+' relato(s) na base ativa.':'';
 $('betaDelete').hidden=!(count>0);
}
async function view(signal,action='me'){
 const info=await call('/access',{action},signal);
 $('self').hidden=false;$('request').hidden=info.state!=='new';
 $('state').textContent={new:'Ao solicitar, você compartilha seu e-mail e identificador Google do Firebase com a administração do Rede Prof.',pending:'Solicitação enviada. Aguarde a aprovação.',approved:'Acesso aprovado. Você já pode gerar materiais.',suspended:'Acesso suspenso. Procure a administração.',changed:'A conta mudou. Procure a administração.'}[info.state];
 $('selfAttempts').replaceChildren();
 if(info.state==='approved'){$('state').textContent+=' Meu consumo hoje: '+info.used+' de 5.';renderTentativas($('selfAttempts'),info);}
 $('gate').hidden=!info.admin;
 $('betaSelf').hidden=false;
 try{
   const p=await call('/access',{action:'beta-me'},signal);
   $('betaState').textContent=({none:'Você ainda não está na lista de participantes. Aguarde a inclusão pela administração.',active:'Você participa até '+new Date(p.until).toLocaleDateString('pt-BR')+'.',ended:'Sua participação foi encerrada.',expired:'Seu período de participação terminou.'})[p.state];
   $('betaForm').hidden=p.state!=='active';showReportCount(p.reportCount);
 }catch(e){if(signal.aborted)throw e;$('betaState').textContent='A central do Programa Beta está indisponível no momento.';$('betaForm').hidden=true;showReportCount(null)}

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
 if(!box.hidden){box.hidden=true;box.replaceChildren();$('historyButton').setAttribute('aria-expanded','false');return}
 const {events}=await call('/admin',{action:'audit'},signal);
 box.replaceChildren();add(box,'h3','Últimas 50 ações');
 const names={'beta-enroll':'Participante incluído','beta-end':'Participação encerrada','beta-delete-admin':'Relatos excluídos',register:'Chave cadastrada',open:'Painel aberto',lock:'Painel bloqueado',approve:'Acesso aprovado',deny:'Pedido recusado',suspend:'Acesso suspenso',restore:'Acesso reativado'};
 for(const event of events){
   const row=add(box,'article','');add(row,'strong',names[event.action]);add(row,'span',event.target).style.overflowWrap='anywhere';add(row,'small',new Date(event.at).toLocaleString('pt-BR'));
 }
 box.hidden=false;$('historyButton').setAttribute('aria-expanded','true');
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
$('betaRefresh').onclick=()=>run(async signal=>{await loadBeta(signal);render()});
$('betaDelete').onclick=()=>{
 if(!confirm('Apagar todos os seus relatos da base ativa? Essa ação não afeta seus registros pedagógicos, participação ou acesso à IA.'))return;
 run(async signal=>{
   $('betaFeedbackStatus').textContent='Apagando relatos…';
   try{
     const result=await call('/access',{action:'beta-delete',confirm:true},signal);
     if(!result.ok)throw Error('error');
     showReportCount(0);$('betaFeedbackStatus').textContent='Seus relatos foram apagados da base ativa.';
   }catch(e){if(!signal.aborted)$('betaFeedbackStatus').textContent='Não foi possível confirmar a exclusão. Tente novamente.';}
 });
};
$('betaForm').onsubmit=e=>{
 e.preventDefault();
 const form=$('betaForm');
 if(!form.reportValidity())return;
 const data={action:'beta-report',type:$('betaType').value,rating:$('betaRating').value?Number($('betaRating').value):null,message:$('betaMessage').value.trim(),consent:$('betaConsent').checked};
 run(async signal=>{
   $('betaFeedbackStatus').textContent='Enviando…';
   try{
     const result=await call('/access',data,signal);
     if(!result.ok)throw Error('error');
     form.reset();$('betaDelete').hidden=false;$('betaReportCount').textContent='Você possui relatos enviados.';$('betaFeedbackStatus').textContent='Relato recebido. Obrigado por ajudar a melhorar o RedeProf!';
   }catch(err){
     if(signal.aborted)return;
     $('betaFeedbackStatus').textContent=({DAILY_REPORT:'Você já enviou um relato neste período. Tente novamente amanhã.',INVALID_REPORT:'Revise o texto e retire informações pessoais. Use entre 10 e 1200 caracteres.',NOT_PARTICIPANT:'Sua participação não está ativa.'})[err.message]||'Não foi possível confirmar o envio. Seu texto continua aqui; tente novamente.';
   }
 });
};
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
