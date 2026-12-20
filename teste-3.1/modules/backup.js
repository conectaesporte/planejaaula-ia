import {abrirBanco,listar,adicionarQuestoesAusentes} from './questoes-db.js';
import {draftSlots,BACKUP_V1,BACKUP_V2,normalizeDraftSlots,planDraftRestore} from './backup-drafts.js';

const $=id=>document.getElementById(id);
const dialog=$('paBackup'),escopo=$('paBackupEscopo'),arquivo=$('paBackupArquivo');
const legenda={materials:'Materiais',questions:'Questões',provas:'Provas montadas'};
const colecoes=Object.keys(legenda);
const formato=BACKUP_V2,limite=12*1024*1024;
const texto=v=>typeof v==='string'?v:'';
const data=v=>Number.isFinite(Date.parse(v))?v:'1970-01-01T00:00:00.000Z';
const objeto=v=>v&&typeof v==='object'&&!Array.isArray(v);
let previa=null,ocupado=false,geracao=0;
const status=mensagem=>$('paBackupStatus').textContent=mensagem;

function ponte(evento){
 let api;
 window.dispatchEvent(new CustomEvent(evento,{detail:{receive:valor=>{api=valor}}}));
 return api;
}
function contexto(){
 const local=ponte('pa-backup-local-library'),geracaoInicial=geracao;
 const conta=escopo.value==='conta'?ponte('pa-backup-account'):null;
 if(!local||(escopo.value==='conta'&&!conta))throw Error('Conecte a conta para acessar esse backup.');
 const workspace=window.RedeProfDados?.current(),uid=workspace?.uid??conta?.uid??null;
 const sufixo=uid?'conta:'+encodeURIComponent(uid):'visitante';
 return {local,conta,uid,sufixo,provas:'planejaaula-provas-montadas-v1:'+sufixo+':',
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
async function lerAcervo(ctx){
 exigirSessao(ctx);
 const materials=ctx.conta?ctx.conta.ler('materials'):ctx.local.ler();
 const questions=ctx.conta?ctx.conta.ler('questions'):await comBanco(listar);
 exigirSessao(ctx);
 const provas=Object.keys(localStorage).filter(k=>k.startsWith(ctx.provas)).map(chave=>{
  const prova=JSON.parse(localStorage.getItem(chave));
  if(!objeto(prova))throw Error('Uma prova salva está inválida.');
  return {...prova,id:chave.slice(ctx.provas.length)};
 });
 const rascunhos=ctx.rascunhos.map(chave=>JSON.parse(localStorage.getItem(chave)));
 return {materials,questions,provas,rascunhos};
}
function normalizarAcervo(dados,ctx,versao=formato){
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
 return acervo;
}
async function baixar(){
 const ctx=contexto(),dados=normalizarAcervo(await lerAcervo(ctx),ctx);
 const arquivo={formato,destino:await destino(ctx),dados};
 exigirSessao(ctx);
 const blob=new Blob([JSON.stringify(arquivo)],{type:'application/json'});
 if(blob.size>limite)throw Error('O backup ultrapassa o limite de 12 MB.');
 const url=URL.createObjectURL(blob),link=document.createElement('a');
 link.href=url;link.download='planejaaula-backup-'+new Date().toISOString().slice(0,10)+'.json';
 link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 status('Backup pronto para baixar.');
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
async function conferir(){
 limparPrevia();
 const file=arquivo.files[0];
 if(!file)return;
 if(file.size>limite)throw Error('Escolha um backup de até 12 MB.');
 const ctx=contexto(),entrada=JSON.parse(await file.text());
 if(![BACKUP_V1,BACKUP_V2].includes(entrada?.formato))throw Error('Este arquivo não é um backup do PlanejaAula.');
 if(JSON.stringify(entrada.destino)!==JSON.stringify(await destino(ctx)))
  throw Error('Selecione o mesmo acervo e, se aplicável, entre com a conta que criou o backup.');
 const dados=normalizarAcervo(entrada.dados,ctx,entrada.formato),atuais=await lerAcervo(ctx);
 exigirSessao(ctx);
 const linhas=colecoes.map(colecao=>{
  const {novos,conflitos,repetidos}=classificar(dados[colecao],atuais[colecao],colecao,ctx);
  return legenda[colecao]+': '+novos.length+' novo(s), '+conflitos.length+' diferente(s) com o mesmo identificador, '+repetidos+' já existente(s).';
 });
 const planos=planDraftRestore(dados.rascunhos,atuais.rascunhos.map(item=>normalizarRascunho(item,ctx)));
 linhas.push('Rascunhos: '+planos.writes.length+' pronto(s) para restaurar, '+planos.identical+' já existente(s), '+planos.blocked+' sem espaço livre. Os atuais serão mantidos.');
 $('paBackupContagem').replaceChildren(...linhas.map(texto=>{
  const li=document.createElement('li');li.textContent=texto;return li;
 }));
 previa={ctx,dados};$('paBackupPrevia').hidden=false;
 status('Confira o que será restaurado.');
}
async function selecionarRegistros(estado,copiar){
 const itens=[...estado.novos],ids=new Set([...estado.porId.keys(),...itens.map(item=>String(item.id))]);
 if(copiar)for(const item of estado.conflitos){
  const id='backup-'+await hash(JSON.stringify(item));
  if(!ids.has(id)){itens.push({...item,id});ids.add(id);}
 }
 return itens;
}
async function restaurar(){
 if(!previa)return;
 const {ctx,dados}=previa,copiar=$('paBackupConflitos').value==='copiar';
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
   arquivo.value='';limparPrevia();
   status('Restaurado: '+resumir(feitos)+'.'+(bloqueados?' '+bloqueados+' rascunho(s) sem espaço livre; os atuais foram preservados. Libere espaço apenas se desejar e tente de novo.':''));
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
 previa=null;$('paBackupPrevia').hidden=true;
 $('paBackupContagem').replaceChildren();
}
async function acao(fn){
 if(ocupado)return;
 ocupado=true;
 const controles=[$('paBackupBaixar'),$('paBackupRestaurar'),escopo,arquivo];
 controles.forEach(el=>el.disabled=true);
 try{await fn();}catch(erro){status(erro instanceof SyntaxError?'O arquivo JSON está inválido.':erro.message);}
 finally{ocupado=false;controles.forEach(el=>el.disabled=false);}
}
function atualizarConta(){
 const habilitada=!!ponte('pa-backup-account');
 escopo.options[1].disabled=!habilitada;
 if(!habilitada)escopo.value='local';
}
$('paBackupAbrir').onclick=()=>{
 atualizarConta();arquivo.value='';limparPrevia();status('');dialog.showModal();
};
escopo.onchange=()=>{geracao++;arquivo.value='';limparPrevia();status('');};
arquivo.onchange=()=>acao(conferir);
$('paBackupBaixar').onclick=()=>acao(baixar);
$('paBackupRestaurar').onclick=()=>acao(restaurar);
window.addEventListener('pa-local-account-change',()=>{
 geracao++;atualizarConta();arquivo.value='';limparPrevia();
 if(dialog.open)status('A sessão mudou. Selecione o acervo e confira novamente o arquivo.');
});
