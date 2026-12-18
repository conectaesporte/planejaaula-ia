import {abrirBanco,listar} from './questoes-db.js';

const $=id=>document.getElementById(id);
const modal=$('paBusca'),termo=$('paBuscaTermo'),tipo=$('paBuscaTipo'),lista=$('paBuscaResultados');
const normal=valor=>String(valor??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const etiquetas={plano:'Plano de aula',avaliacao:'Prova ou atividade',questao:'Questão',material:'Material'};
let acervo=[],sessaoBusca=0,buscaParcial=false,carregando=false;
function indexar(registro,colecao,conta){
 const dados=colecao==='questions'?registro:registro?.dados;
 if(!dados||registro.id==null)return;
 if(colecao==='materials'&&acervo.some(x=>x.colecao===colecao&&String(x.id)===String(registro.id)))return;
 const categoria=colecao==='questions'?'questao':dados.modo==='plano'||dados.modo==='avaliacao'?dados.modo:'material';
 const titulo=String(categoria==='questao'?dados.enunciado||'Questão sem enunciado':
  registro.tituloIndividual||dados.conteudo||registro.titulo||'Material sem título');
 acervo.push({id:registro.id,colecao,conta,categoria,titulo,
  meta:[etiquetas[categoria],dados.disciplina,dados.serie,dados.turmaIdentificacao,conta?'Minha conta':'Neste dispositivo'].filter(Boolean).join(' · '),
  indice:normal([titulo,dados.conteudo,dados.disciplina,dados.serie,dados.turmaIdentificacao,dados.turmaPeriodo,dados.bncc,dados.etiquetas].filter(Boolean).join(' '))});
}
function abrirResultado(item){
 modal.close();
 if(item.conta){
  let aberto=false;
  window.dispatchEvent(new CustomEvent('pa-open-search-account-record',{detail:{
   colecao:item.colecao,id:item.id,receive:valor=>{aberto=valor===true;}
  }}));
  if(!aberto&&!document.querySelector('dialog[open]')){modal.showModal();$('paBuscaStatus').textContent='Este resultado não está mais disponível na conta conectada.';}
 }else if(item.colecao==='questions')window.abrirQuestaoDaBusca(item.id);
 else window.abrirMaterial(item.id);
}
function render(){
 lista.replaceChildren();
 const partes=normal(termo.value).split(/\s+/).filter(Boolean);
 const status=$('paBuscaStatus');
 if(!partes.length){status.textContent='Digite um tema, disciplina ou turma.';return;}
 const encontrados=acervo.filter(item=>(!tipo.value||tipo.value===item.categoria)&&partes.every(p=>item.indice.includes(p)));
 status.textContent=(encontrados.length?encontrados.length+' resultado(s)'+(encontrados.length>40?' · exibindo 40':''):'Nenhum resultado encontrado.')+
  (carregando?' Buscando questões no dispositivo…':buscaParcial?' Parte do acervo não pôde ser consultada.':'');
 for(const item of encontrados.slice(0,40)){
  const li=document.createElement('li'),botao=document.createElement('button'),titulo=document.createElement('strong'),meta=document.createElement('small');
  botao.type='button';botao.className='secondary';titulo.textContent=item.titulo;meta.textContent=item.meta;
  botao.append(titulo,meta);botao.onclick=()=>abrirResultado(item);li.append(botao);lista.append(li);
 }
}
async function abrirBusca(){
 const sessao=++sessaoBusca;
 acervo=[];buscaParcial=false;carregando=true;
 window.dispatchEvent(new CustomEvent('pa-search-local-materials',{detail:{
  receive:registros=>registros.forEach(registro=>indexar(registro,'materials',false))
 }}));
 window.dispatchEvent(new CustomEvent('pa-search-account-records',{detail:{
  receive:(colecao,registros)=>{
   if(registros)registros.forEach(registro=>indexar(registro,colecao,true));
   else buscaParcial=true;
  }
 }}));
 if(!modal.open)modal.showModal();render();
 let banco;
 try{
  banco=await abrirBanco(document.documentElement.dataset.bqDb||undefined);
  const questoes=await listar(banco);
  if(sessao===sessaoBusca)questoes.forEach(questao=>indexar(questao,'questions',false));
 }catch{if(sessao===sessaoBusca)buscaParcial=true;}
 finally{banco?.close();if(sessao===sessaoBusca){carregando=false;render();}}
}
$('paBuscaAbrir').onclick=abrirBusca;
termo.oninput=render;tipo.onchange=render;
let contaAtual=null;
window.addEventListener('pa-local-account-change',e=>{
 const uid=e.detail?.uid??null;
 if(uid===contaAtual)return;
 contaAtual=uid;
 ++sessaoBusca;acervo=[];termo.value='';lista.replaceChildren();
 if(modal.open)modal.close();
});
