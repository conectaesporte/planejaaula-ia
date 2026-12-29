import {abrirBanco,listar,adicionarQuestoesAusentes} from './questoes-db.js';
import {draftSlots,BACKUP_V1,BACKUP_V2,BACKUP_V3,normalizeDraftSlots,planDraftRestore} from './backup-drafts.js';
import {normalizeWorkspaceRecords,planWorkspaceRestore} from './backup-workspace.js';

const $=id=>document.getElementById(id);
const dialog=$('paBackup'),escopo=$('paBackupEscopo'),arquivo=$('paBackupArquivo');
const legenda={materials:'Materiais',questions:'Questões',provas:'Provas montadas'};
const colecoes=Object.keys(legenda);
const limite=12*1024*1024;
const formatoPara=ctx=>ctx.conta?BACKUP_V2:BACKUP_V3;
const texto=v=>typeof v==='string'?v:'';
const data=v=>Number.isFinite(Date.parse(v))?v:'1970-01-01T00:00:00.000Z';
const objeto=v=>v&&typeof v==='object'&&!Array.isArray(v);
let previa=null,ocupado=false,geracao=0,modo="",arquivoPendente=null;
const status=mensagem=>{
 const el=$('paBackupStatus');el.textContent=mensagem;
 if(mensagem&&dialog.open)el.scrollIntoView({block:'nearest'});
};

function ponte(evento){
 let api;
 window.dispatchEvent(new CustomEvent(evento,{detail:{receive:valor=>{api=valor}}}));
 return api;
}
const reserved=new Set(['__proto__','constructor','prototype','tokenIA','bqIAToken','accessToken','refreshToken','idToken','apiKey','password','senha','authorization','isAdmin','admin','role','roles','approved','quota','customClaims'].map(x=>x.toLowerCase()));
function safeField(k,value){return reserved.has(k.toLowerCase())?undefined:value}
function contexto(){
 const local=ponte('pa-backup-local-library'),geracaoInicial=geracao;
 const conta=escopo.value==='conta'?ponte('pa-backup-account'):null;
 if(!local||(escopo.value==='conta'&&!conta))throw Error('Conecte a conta para acessar esse backup.');
 const workspace=window.RedeProfDados?.current(),uid=workspace?.uid??conta?.uid??null;
 const sufixo=uid?'conta:'+encodeURIComponent(uid):'visitante';
 return {local,conta,workspace,uid,sufixo,provas:'planejaaula-provas-montadas-v1:'+sufixo+':',
  rascunhos:draftSlots('planejaaula-rascunho-v1:'+sufixo),ativa:()=>geracao===geracaoInicial&&(!workspace||window.RedeProfDados.current()===workspace)&&(!conta||conta.ativa())};
}
function exigirSessao(ctx){
 if(!ctx.ativa())throw Error('A sessão mudou. Confira novamente o arquivo.');
}
async function hash(valor){
 const bytes=new TextEncoder().encode(valor);
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
  byte=>byte.toString(16).padStart(2,'0')).join('');
}
async function destino(ctx){
 return ctx.uid?{tipo:'conta',chave:await hash(ctx.uid),...(ctx.conta?{}:{acervo:'principal'})}:{tipo:'local'};
}
function campos(dados,nomes){
 return Object.fromEntries(nomes.filter(k=>typeof dados[k]==='string').map(k=>[k,dados[k]]));
}
function questao(record){
 const id=record.id;
 const alternativas=Array.isArray(record.alternativas)?record.alternativas.map(a=>({
  id:String(a.id??''),texto:texto(a.texto)
 })):[];
 return {...(id==null?{}:{id}),...campos(record,[
  'disciplina','serie','conteudo','dificuldade','tipo','bncc','bloom','enunciado','justificativa',
  'fonte','etiquetas','respostaEsperada','origem','status'
 ]),respostaCorreta:String(record.respostaCorreta??''),alternativas};
}
function validoQuestao(item){
 return objeto(item)&&typeof item.enunciado==='string'&&
  (item.alternativas==null||Array.isArray(item.alternativas)&&item.alternativas.every(a=>objeto(a)&&typeof a.texto==='string'));
}
function normalizar(item,colecao,ctx){
 if(!objeto(item)||!['string','number'].includes(typeof item.id)||!String(item.id).trim())throw Error('Identificador inválido no arquivo.');
 const id=colecao==='questions'&&!ctx.conta?item.id:String(item.id);
 if(colecao==='materials'){
  if(!objeto(item.dados)||typeof item.html!=='string')throw Error('Material inválido no arquivo.');
  const dados=campos(item.dados,ctx.local.campos);
  return {id,dados,html:window.htmlSeguro(item.html),atualizado:data(item.atualizado),criado:data(item.criado),
   ...campos(item,['tituloIndividual','localRevisionOf','localRevisionAt'])};
 }
 if(colecao==='questions'){
  if(!validoQuestao(item))throw Error('Questão inválida no arquivo.');
  return {...questao(item),id,criado:data(item.criado),atualizado:data(item.atualizado),
   favorita:!!item.favorita,versao:Number.isFinite(item.versao)?item.versao:1,utilizacoes:Number.isFinite(item.utilizacoes)?item.utilizacoes:0,
   materialOrigem:['string','number'].includes(typeof item.materialOrigem)?item.materialOrigem:null,
   numeroOrigem:Number.isFinite(item.numeroOrigem)?item.numeroOrigem:null};
 }
 if(typeof item.titulo!=='string'||!Array.isArray(item.cadernos)||item.cadernos.length<1||item.cadernos.length>4||
   !item.cadernos.every(c=>Array.isArray(c)&&c.length&&c.every(validoQuestao)))throw Error('Prova montada inválida no arquivo.');
 return {id,titulo:item.titulo,salvaEm:data(item.salvaEm),cadernos:item.cadernos.map(c=>c.map(questao))};
}
function normalizarRascunho(item,ctx){
 if(item===null)return null;
 if(!objeto(item)||!objeto(item.dados)||!['plano','avaliacao'].includes(item.dados.modo)||
    ![0,1,2].includes(item.passo))throw Error('Rascunho inválido no arquivo.');
 return {dados:campos(item.dados,ctx.local.campos),passo:item.passo,atualizado:data(item.atualizado)};
}
async function comBanco(fn){
 const db=await abrirBanco(document.documentElement.dataset.bqDb||undefined);
 try{return await fn(db);}finally{db.close();}
}
function lerGestao(ctx){
 exigirSessao(ctx);
 if(ctx.conta||!ctx.workspace)throw Error('Selecione o acervo principal para turmas e agenda.');
 return ctx.local.lerGestao();
}
async function lerAcervo(ctx,gestao=false){
 exigirSessao(ctx);
 const questions=ctx.conta?ctx.conta.ler('questions'):await comBanco(listar);
 exigirSessao(ctx);
 const materials=ctx.conta?ctx.conta.ler('materials'):ctx.local.ler();
 const provas=Object.keys(localStorage).filter(k=>k.startsWith(ctx.provas)).map(chave=>{
  const prova=JSON.parse(localStorage.getItem(chave));
  if(!objeto(prova))throw Error('Uma prova salva está inválida.');
  return {...prova,id:chave.slice(ctx.provas.length)};
 });
 const rascunhos=ctx.rascunhos.map(chave=>JSON.parse(localStorage.getItem(chave)));
 return {materials,questions,provas,rascunhos,...(gestao?{...lerGestao(ctx),planejamentos:window.RedeProfLetivo.open(localStorage,ctx.workspace.scope).read().rows}:{})};
}
function normalizarAcervo(dados,ctx,versao){
 if(!objeto(dados))throw Error('Conteúdo do backup inválido.');
 const acervo={rascunhos:normalizeDraftSlots(dados,versao,item=>normalizarRascunho(item,ctx))};
 for(const colecao of colecoes){
  if(!Array.isArray(dados[colecao]))throw Error('Coleção ausente no backup.');
  const ids=new Set();
  acervo[colecao]=dados[colecao].map(item=>{
   const registro=normalizar(item,colecao,ctx),id=String(registro.id);
   if(ids.has(id))throw Error('O arquivo possui identificadores duplicados.');
   ids.add(id);
   return registro;
  });
 }
 if(versao===BACKUP_V3){
  if(ctx.conta||!ctx.workspace)throw Error('Selecione o acervo principal para backups V3.');
  Object.assign(acervo,normalizeWorkspaceRecords(dados));
  acervo.planejamentos=window.RedeProfLetivo.normalizeRows(Object.hasOwn(dados,'planejamentos')?dados.planejamentos:[]);
 }
 return acervo;
}

const pass=$('rpPass'),repeat=$('rpRepeat'),encoder=new TextEncoder();
function clearPasswords(){pass.value=repeat.value=''}
dialog.addEventListener('close',()=>{geracao++;clearPasswords();arquivo.value='';limparPrevia()});
window.addEventListener('pagehide',()=>{clearPasswords();dialog.close()});
async function protect(bytes,password,encrypt){
 const magic=encoder.encode('RPB1');
 const header=encrypt?crypto.getRandomValues(new Uint8Array(32)):bytes.slice(0,32);
 if(encrypt)header.set(magic);
 else if(bytes.length<48||!magic.every((v,i)=>header[i]===v))throw Error('Formato de backup inválido.');
 const action=encrypt?'encrypt':'decrypt';
 const base=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey']);
 const key=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:header.slice(4,20)},base,{name:'AES-GCM',length:256},false,[action]);
 const result=await crypto.subtle[action]({name:'AES-GCM',iv:header.slice(20),additionalData:header,tagLength:128},key,encrypt?bytes:bytes.subarray(32));
 return encrypt?new Blob([header,result],{type:'application/octet-stream'}):new TextDecoder().decode(result);
}
async function baixar(){
 if(pass.value.trim().length<12)throw Error('Escolha uma senha com pelo menos 12 caracteres.');
 if(pass.value!==repeat.value)throw Error('As senhas não coincidem.');
 const password=pass.value;clearPasswords();
 const ctx=contexto(),formato=formatoPara(ctx),dados=normalizarAcervo(await lerAcervo(ctx,formato===BACKUP_V3),ctx,formato);
 const arquivo={formato,destino:await destino(ctx),dados};
 exigirSessao(ctx);
 const bytes=encoder.encode(JSON.stringify(arquivo,safeField));
 if(bytes.length>limite)throw Error('O backup ultrapassa o limite de 12 MB.');
 const blob=await protect(bytes,password,true);
 exigirSessao(ctx);
 const url=URL.createObjectURL(blob),link=document.createElement('a');
 link.href=url;const hoje=new Date(),local=[hoje.getFullYear(),String(hoje.getMonth()+1).padStart(2,'0'),String(hoje.getDate()).padStart(2,'0')].join('-');
 link.download='redeprof-backup-'+local+'.rpb';
 link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 status(formato===BACKUP_V3?'Backup protegido pronto para baixar.':'Cópia individual protegida pronta para baixar.');
}
function classificar(incoming,atuais,colecao,ctx){
 const porId=new Map(atuais.map(item=>[String(item.id),item]));
 const novos=[],conflitos=[];
 let repetidos=0;
 for(const item of incoming){
  const anterior=porId.get(String(item.id));
  if(!anterior)novos.push(item);
  else if(JSON.stringify(normalizar(anterior,colecao,ctx))===JSON.stringify(item))repetidos++;
  else conflitos.push(item);
 }
 return {novos,conflitos,repetidos,porId};
}
async function conferir(file,password=""){
 limparPrevia();
 if(!file)return;
 const ctx=contexto(),legacy=/\.json$/i.test(file.name);
 if(file.size>limite+(legacy?0:48))throw Error('Escolha um backup de até 12 MB.');
 let raw;
 if(legacy){
  if(!confirm('Arquivo antigo sem criptografia. Abra somente se confiar na origem. Depois salve uma nova cópia protegida. Continuar?'))return;
  raw=await file.text();
 }else{
  if(!password)throw Error('Digite a senha deste backup.');
  try{raw=await protect(new Uint8Array(await file.arrayBuffer()),password,false)}
  catch{throw Error('Senha incorreta ou arquivo danificado. Confira a senha e tente novamente.')}
 }
 exigirSessao(ctx);
 const entrada=JSON.parse(raw,safeField);
 if(![BACKUP_V1,BACKUP_V2,BACKUP_V3].includes(entrada?.formato))throw Error('Este arquivo não é um backup do PlanejaAula.');
 if(entrada.formato===BACKUP_V3&&legacy)throw Error('O Backup V3 deve estar criptografado (.rpb).');
 if(JSON.stringify(entrada.destino)!==JSON.stringify(await destino(ctx)))
  throw Error('Selecione o mesmo acervo e, se aplicável, entre com a conta que criou o backup.');
 const v3=entrada.formato===BACKUP_V3;
 const dados=normalizarAcervo(entrada.dados,ctx,entrada.formato),atuais=await lerAcervo(ctx,v3);
 exigirSessao(ctx);
 const plan=v3?planejarV3(dados,atuais,ctx):null;
 const linhas=[];
 let novosTotal=0;
 function linha(label,novos,repetidos,conflitos=0,bloqueados=0,motivo='com vínculo indisponível'){
  novosTotal+=novos;
  const detalhes=[novos&&novos+' para recuperar',repetidos&&repetidos+' já existente(s)',conflitos&&conflitos+' com conteúdo diferente',bloqueados&&bloqueados+' '+motivo].filter(Boolean);
  if(detalhes.length)linhas.push({label,detalhes:detalhes.join(' · ')});
 }
 (v3?['questions','provas']:colecoes).forEach(colecao=>{
  const incoming=v3&&colecao==='questions'?plan.questions:dados[colecao];
  const {novos,conflitos,repetidos}=classificar(incoming,atuais[colecao],colecao,ctx);
  linha(legenda[colecao],novos.length,repetidos,conflitos.length);
 });
 if(v3){
  for(const [kind,label] of [['turmas','Turmas'],['materials','Materiais'],['agenda','Agenda']]){
   const p=plan.workspace[kind];
   linha(label,p.writes.length,p.identical,p.conflicts,p.blocked);
  }
  const p=plan.planejamentos;
  linha('Planejamentos letivos',p.writes.length,p.identical,p.conflicts,p.blocked);
  if(p.capacity)linha('Planejamentos letivos',0,0,0,p.capacity,'sem espaço livre');
  if(plan.questionsBlocked)linha('Questões',0,0,0,plan.questionsBlocked,'sem material vinculado');
  if(plan.draftsBlocked)linha('Rascunhos',0,0,0,plan.draftsBlocked,'sem turma vinculada');
 }
 const planos=planDraftRestore(v3?plan.drafts:dados.rascunhos,atuais.rascunhos.map(item=>normalizarRascunho(item,ctx)));
 linha('Rascunhos',planos.writes.length,planos.identical,0,planos.blocked,'sem espaço livre');
 $('paBackupContagem').replaceChildren(...linhas.map(({label,detalhes})=>{
  const li=document.createElement('li'),titulo=document.createElement('strong'),info=document.createElement('span');
  titulo.textContent=label;info.textContent=detalhes;li.append(titulo,info);return li;
 }));
 previa={ctx,dados,v3};$('paBackupPrevia').hidden=false;
 $('paBackupConflitos').value='manter';$('paBackupConflitos').disabled=v3;$('paBackupOpcoesConflitos').hidden=v3;$('paBackupV3Aviso').hidden=!v3;
 $('paBackupDesbloquear').hidden=true;
 status(novosTotal?novosTotal+' registro(s) pronto(s) para recuperar. Confira abaixo.':v3?'Nenhum registro novo disponível. Você pode fechar sem restaurar.':'Nenhum registro novo. Confira se há itens diferentes que deseja importar como cópia.');
 $('paBackupPrevia').scrollIntoView({block:'start'});
}
async function selecionarRegistros(estado,copiar){
 const itens=[...estado.novos],ids=new Set([...estado.porId.keys(),...itens.map(item=>String(item.id))]);
 if(copiar)for(const item of estado.conflitos){
  const id='backup-'+await hash(JSON.stringify(item));
  if(!ids.has(id)){itens.push({...item,id});ids.add(id);}
 }
 return itens;
}
// V3 preserves the original IDs. Never copy a conflicting record under a new ID.
function planejarV3(dados,atuais,ctx,onlyPresent=false){
 const workspace=planWorkspaceRestore(dados,{turmas:atuais.turmas,agenda:atuais.agenda,materials:atuais.materials.map(item=>normalizar(item,'materials',ctx))});
 const eligible=kind=>new Set(workspace[kind].compatibleIds.filter(id=>!onlyPresent||!workspace[kind].writes.some(row=>row.id===id)));
 const turmas=eligible('turmas'),materials=eligible('materials');
 const questions=dados.questions.filter(q=>q.materialOrigem==null||q.materialOrigem===''||materials.has(String(q.materialOrigem)));
 const drafts=dados.rascunhos.map(d=>d?.dados.turmaVinculo&&!turmas.has(d.dados.turmaVinculo)?null:d);
 const planejamentos=window.RedeProfLetivo.planRestore(dados.planejamentos,atuais.planejamentos,turmas);
 return {workspace,questions,drafts,planejamentos,eligibleTurmas:turmas,questionsBlocked:dados.questions.length-questions.length,draftsBlocked:dados.rascunhos.filter(Boolean).length-drafts.filter(Boolean).length};
}
async function restaurarV3(ctx,dados){
 const feitos={turmas:0,agenda:0,materials:0,questions:0,provas:0,rascunho:0,planejamentos:0};
 const report=()=>resumir(feitos)+', '+feitos.turmas+' turma(s) e '+feitos.agenda+' aula(s), '+feitos.planejamentos+' planejamento(s) letivo(s)';
 const restore=async()=>{
  try{
   if(!navigator.locks)throw Error('Este navegador não oferece o bloqueio necessário para uma restauração V3 segura.');
   exigirSessao(ctx);
   // Re-read scoped, current records while holding the import lock. No await between the
   // dependency plan and the three synchronous, optimistic-snapshot-checked writes.
   const atuais=await lerAcervo(ctx,true);
   exigirSessao(ctx);
   const plan=planejarV3(dados,atuais,ctx);
   for(const kind of ['turmas','materials','agenda']){
    exigirSessao(ctx);
    const additions=plan.workspace[kind].writes;
    if(!additions.length)continue;
    const next=[...atuais[kind],...additions];
    if(kind==='materials')ctx.local.gravar(next);
    else ctx.local.gravarGestao(kind,next);
    feitos[kind]=additions.length;
   }
   // Dependent records may be imported only if their references are now present and compatible.
   const fresh=await lerAcervo(ctx,true);exigirSessao(ctx);
   const allowed=planejarV3(dados,fresh,ctx,true);
   const qs=classificar(allowed.questions,fresh.questions,'questions',ctx).novos;
   if(qs.length)feitos.questions=await comBanco(db=>adicionarQuestoesAusentes(db,qs));
   exigirSessao(ctx);
   const after=await lerAcervo(ctx,true);exigirSessao(ctx);
   const currentPlan=planejarV3(dados,after,ctx,true);
   for(const {id,...prova} of classificar(dados.provas,after.provas,'provas',ctx).novos){
    const chave=ctx.provas+id;
    if(localStorage.getItem(chave)===null){localStorage.setItem(chave,JSON.stringify(prova));feitos.provas++;}
   }
   const drafts=planDraftRestore(currentPlan.drafts,after.rascunhos.map(item=>normalizarRascunho(item,ctx)));
   let semEspaco=drafts.blocked;
   for(const {slot,draft} of drafts.writes){
    exigirSessao(ctx);
    const chave=ctx.rascunhos[slot];
    if(localStorage.getItem(chave)!==null){semEspaco++;continue;}
    localStorage.setItem(chave,JSON.stringify(draft));feitos.rascunho++;
   }
   exigirSessao(ctx);
   const planejamentos=window.RedeProfLetivo.open(localStorage,ctx.workspace.scope).restore(dados.planejamentos,currentPlan.eligibleTurmas);
   feitos.planejamentos=planejamentos.writes.length;
   if(feitos.planejamentos)window.dispatchEvent(new Event('rp-letivo-restored'));
   const blocked=Object.values(currentPlan.workspace).reduce((n,p)=>n+p.conflicts+p.blocked,0)+currentPlan.questionsBlocked+currentPlan.draftsBlocked+planejamentos.conflicts+planejamentos.blocked;
   const others=classificar(allowed.questions,fresh.questions,'questions',ctx).conflitos.length+classificar(dados.provas,after.provas,'provas',ctx).conflitos.length;
   limparArquivo();
   status((Object.values(feitos).some(Boolean)?'Restaurado: '+report()+'. ':'Nenhum registro novo foi recuperado. Seus registros foram mantidos. ')+(blocked+others?' '+(blocked+others)+' item(ns) em conflito ou com vínculo indisponível foram preservados sem importação.':'')+(semEspaco?' '+semEspaco+' rascunho(s) sem espaço livre.':'')+(planejamentos.capacity?' '+planejamentos.capacity+' planejamento(s) sem espaço livre.':''));
  }catch(erro){
   if(ctx.ativa())status('Restauração interrompida. Gravados: '+report()+'. '+erro.message+' Tente novamente; os registros já importados serão preservados.');
  }finally{if(ctx.ativa())ctx.local.depois();}
 };
 if(!navigator.locks)throw Error('Este navegador não oferece o bloqueio necessário para uma restauração V3 segura.');
 await navigator.locks.request('planejaaula-local-import',restore);
}
async function restaurar(){
 if(!previa)return;
 const {ctx,dados,v3}=previa;
 if(v3)return restaurarV3(ctx,dados);
 const copiar=$('paBackupConflitos').value==='copiar';
 const restaurarAcervo=async()=>{
  const atuais=await lerAcervo(ctx),entrada={};
  for(const colecao of colecoes)
   entrada[colecao]=await selecionarRegistros(classificar(dados[colecao],atuais[colecao],colecao,ctx),copiar);
  const feitos={materials:0,questions:0,provas:0,rascunho:0};
  try{
   exigirSessao(ctx);
   if(ctx.conta)feitos.materials=ctx.conta.adicionar('materials',entrada.materials);
   else if(entrada.materials.length){
    const recentes=ctx.local.ler(),ids=new Set(recentes.map(item=>String(item.id)));
    const novos=entrada.materials.filter(item=>!ids.has(String(item.id)));
    if(novos.length)ctx.local.gravar([...recentes,...novos]);
    feitos.materials=novos.length;
   }
   exigirSessao(ctx);
   if(ctx.conta)feitos.questions=ctx.conta.adicionar('questions',entrada.questions);
   else if(entrada.questions.length)
    feitos.questions=await comBanco(db=>adicionarQuestoesAusentes(db,entrada.questions));
   exigirSessao(ctx);
   for(const {id,...prova} of entrada.provas){
    const chave=ctx.provas+id;
    if(localStorage.getItem(chave)===null){localStorage.setItem(chave,JSON.stringify(prova));feitos.provas++;}
   }
   // Re-read after asynchronous imports. Never replace an existing draft.
   const planos=planDraftRestore(dados.rascunhos,ctx.rascunhos.map(chave=>normalizarRascunho(JSON.parse(localStorage.getItem(chave)),ctx)));
   let bloqueados=planos.blocked;
   for(const {slot,draft} of planos.writes){
    exigirSessao(ctx);
    const chave=ctx.rascunhos[slot];
    if(localStorage.getItem(chave)!==null){bloqueados++;continue;}
    localStorage.setItem(chave,JSON.stringify(draft));feitos.rascunho++;
   }
   limparArquivo();
   status((Object.values(feitos).some(Boolean)?'Restaurado: '+resumir(feitos)+'.':'Nenhum registro novo foi recuperado. Seus registros foram mantidos.')+(bloqueados?' '+bloqueados+' rascunho(s) sem espaço livre; os atuais foram preservados. Libere espaço apenas se desejar e tente de novo.':''));
  }catch(erro){
   status('Restauração interrompida. Gravados: '+resumir(feitos)+'. '+erro.message+
    ' Você pode tentar novamente sem repetir os itens já importados.');
  }finally{if(ctx.ativa())ctx.local.depois();}
 };
 if(navigator.locks)await navigator.locks.request('planejaaula-local-import',restaurarAcervo);
 else await restaurarAcervo();
}
function resumir(v){
 return v.materials+' material(is), '+v.questions+' questão(ões), '+v.provas+' prova(s) e '+v.rascunho+' rascunho(s)';
}
function limparPrevia(){
 previa=null;$('paBackupPrevia').hidden=true;$('paBackupConflitos').disabled=false;$('paBackupV3Aviso').hidden=true;
 $('paBackupContagem').replaceChildren();$('paBackupOpcoesConflitos').hidden=false;
}
async function acao(fn,mensagem){
 if(ocupado)return;
 ocupado=true;
 const controles=[...dialog.querySelectorAll('button,input,select')];
 const estados=controles.map(el=>el.disabled);
 controles.forEach(el=>el.disabled=true);
 $('paBackupProgresso').hidden=false;dialog.setAttribute('aria-busy','true');
 status(mensagem);
 try{await fn();}catch(erro){status(erro instanceof SyntaxError?'O arquivo JSON está inválido.':erro.message);}
 finally{
  ocupado=false;$('paBackupProgresso').hidden=true;dialog.removeAttribute('aria-busy');
  controles.forEach((el,i)=>el.disabled=estados[i]);atualizarConta();
  if(previa)$('paBackupConflitos').disabled=previa.v3;
 }
}
function atualizarConta(){
 const habilitada=!!ponte('pa-backup-account');
 escopo.options[1].disabled=!habilitada;
 $('paBackupConta').hidden=!habilitada;
 if(!habilitada)escopo.value='local';
 $('paBackupAcervoInfo').textContent=escopo.value==='conta'?'Materiais, questões, provas e rascunhos das cópias individuais.':'Turmas, agenda, planejamentos letivos, materiais, questões, provas e rascunhos. Preferências não incluídas. Para recuperar planejamentos, use a versão 5.0 ou posterior.';
}
function limparArquivo(){
 arquivoPendente=null;arquivo.value='';$('rpRestorePass').value='';
 $('paBackupNome').hidden=true;$('paBackupNome').textContent='';$('paBackupArquivoTexto').textContent='Escolher arquivo';
 $('paBackupDesbloquear').hidden=true;limparPrevia();
}
function selecionarModo(novo){
 if(ocupado)return;
 geracao++;modo=novo;clearPasswords();limparArquivo();status('');
 $('paBackupInicio').hidden=!!modo;$('paBackupFluxo').hidden=!modo;
 $('paBackupCriacao').hidden=modo!=='criar';$('paBackupImportacao').hidden=modo!=='restaurar';
 $('paBackupEtapa').textContent=modo==='criar'?'Criar backup':'Restaurar backup';
 atualizarConta();dialog.scrollTop=0;
}
function abrir(){
 if(ocupado)return;
 escopo.value='local';selecionarModo('');
 if(!dialog.open)dialog.showModal();
}
$('paBackupAbrir').onclick=abrir;
$('paBackupCriar').onclick=()=>selecionarModo('criar');
$('paBackupImportar').onclick=()=>selecionarModo('restaurar');
$('paBackupVoltar').onclick=()=>selecionarModo('');
$('paBackupFechar').onclick=()=>{if(!ocupado)dialog.close();};
$('paBackupConta').onclick=()=>{
 if(ocupado)return;
 dialog.close();window.dispatchEvent(new Event('rp-open-account-backup'));
};
dialog.addEventListener('cancel',e=>{if(ocupado)e.preventDefault();});
dialog.addEventListener('close',()=>{geracao++;clearPasswords();limparArquivo();});
escopo.onchange=()=>{geracao++;clearPasswords();limparArquivo();status('');atualizarConta();};
arquivo.onchange=()=>{
 if(ocupado||modo!=='restaurar')return;
 const file=arquivo.files[0];limparArquivo();status('');
 if(!file)return;
 if(!/\.(rpb|json)$/i.test(file.name)){status('Escolha um arquivo de backup (.rpb ou .json).');return;}
 if(file.size>limite+48){status('Escolha um backup de até 12 MB.');return;}
 arquivoPendente=file;
 $('paBackupNome').textContent='Arquivo selecionado: '+file.name;$('paBackupNome').hidden=false;$('paBackupArquivoTexto').textContent='Trocar arquivo';
 if(/\.json$/i.test(file.name))acao(()=>conferir(file),'Conferindo arquivo…');
 else{
  $('paBackupDesbloquear').hidden=false;
  $('paBackupDesbloquear').scrollIntoView({block:'nearest'});
 }
};
$('paBackupDesbloquear').onsubmit=e=>{
 e.preventDefault();if(!arquivoPendente||ocupado)return;
 const file=arquivoPendente,password=$('rpRestorePass').value;
 $('rpRestorePass').value='';
 acao(()=>conferir(file,password),'Conferindo senha e arquivo…');
};
$('paBackupBaixar').onclick=()=>acao(baixar,'Protegendo e preparando seu backup…');
$('paBackupRestaurar').onclick=()=>acao(restaurar,'Recuperando seus registros…');
window.addEventListener('pa-local-account-change',()=>{
 geracao++;clearPasswords();limparArquivo();atualizarConta();
 if(dialog.open)status('A sessão mudou. Selecione o acervo e confira novamente o arquivo.');
});
