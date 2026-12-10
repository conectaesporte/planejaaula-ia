const dialog=document.getElementById('paSeletor');
const titulo=document.getElementById('paSeletorTitulo');
const fechar=document.getElementById('paSeletorFechar');
const campo=document.getElementById('paSeletorCampo');
const busca=document.getElementById('paSeletorBusca');
const opcoes=document.getElementById('paSeletorOpcoes');
const vazio=document.getElementById('paSeletorVazio');
const normal=valor=>valor.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const gatilhos=[];
let ativo=null;

function atualizarGatilho({select,botao,valor}){
 valor.textContent=select.selectedOptions[0]?.textContent.trim()||'Selecione';
 botao.disabled=select.disabled;
}
function render(){
 if(!ativo)return;
 const gatilho=ativo,{select}=gatilho;
 const termo=normal(busca.value);
 opcoes.replaceChildren();
 for(const [indice,option] of Array.from(select.options).entries()){
  if(option.hidden||!normal(option.textContent).includes(termo))continue;
  const botao=document.createElement('button');
  botao.type='button';botao.className='pa-seletor-opcao';
  botao.textContent=option.textContent.trim();
  botao.disabled=option.disabled||!!option.closest('optgroup[disabled]');
  botao.setAttribute('aria-pressed',String(option.selected));
  botao.onclick=()=>{
   const mudou=select.selectedIndex!==indice;
   select.selectedIndex=indice;
   dialog.close();
   if(mudou){
    select.dispatchEvent(new Event('input',{bubbles:true}));
    select.dispatchEvent(new Event('change',{bubbles:true}));
   }
   atualizarGatilho(gatilho);
  };
  opcoes.append(botao);
 }
 vazio.hidden=opcoes.childElementCount>0;
}
function abrir(gatilho){
 ativo=gatilho;titulo.textContent=gatilho.label.textContent.trim();
 busca.value='';campo.hidden=gatilho.select.options.length<8;
 render();dialog.showModal();
 gatilho.botao.setAttribute('aria-expanded','true');
 const alvo=campo.hidden?(opcoes.querySelector('[aria-pressed="true"]:not(:disabled)')||fechar):busca;
 alvo.focus();
}
if(dialog&&typeof dialog.showModal==='function'){
 for(const select of document.querySelectorAll('select[data-pa-picker]')){
  const label=select.labels[0];
  if(!label)continue;
  const botao=document.createElement('button'),valor=document.createElement('span');
  botao.type='button';botao.id=select.id+'Gatilho';botao.className='pa-seletor-gatilho';
  valor.id=select.id+'Valor';
  if(!label.id)label.id=select.id+'Rotulo';
  botao.setAttribute('aria-labelledby',label.id+' '+valor.id);
  botao.setAttribute('aria-haspopup','dialog');botao.setAttribute('aria-controls',dialog.id);
  botao.setAttribute('aria-expanded','false');
  const gatilho={select,botao,label,valor};gatilhos.push(gatilho);
  botao.append(valor);select.after(botao);label.htmlFor=botao.id;select.hidden=true;
  botao.onclick=()=>abrir(gatilho);
  select.addEventListener('change',()=>atualizarGatilho(gatilho));
  new MutationObserver(()=>atualizarGatilho(gatilho)).observe(select,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','selected']});
  atualizarGatilho(gatilho);
 }
 fechar.onclick=()=>dialog.close();
 busca.oninput=render;
 dialog.addEventListener('close',()=>{
  ativo?.botao.setAttribute('aria-expanded','false');ativo=null;
 });
 document.addEventListener('pa-update-pickers',()=>gatilhos.forEach(atualizarGatilho));
}
