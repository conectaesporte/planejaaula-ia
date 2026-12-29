// Optional, local tutorial: never submits messages or writes account data.
(()=>{
 'use strict';
 const steps=[
  {title:'Consulte sua agenda',description:'Veja as aulas e compromissos registrados neste dispositivo. Você pode perguntar por hoje, amanhã ou pela semana.',example:'O que tenho hoje?'},
  {title:'Encontre seus materiais',description:'Procure um material que já esteja salvo na biblioteca. Troque o tema pelo que você precisa encontrar.',example:'Me mostre o material de futsal'},
  {title:'Prepare uma aula',description:'Informe o tema, a etapa de ensino e o tempo disponível. A Pipa ajuda a organizar o pedido antes de você decidir se vai gerar um material.',example:'Quero planejar uma aula de Futsal para o 2º ano do Ensino Médio com 50 minutos'},
  {title:'Adapte uma atividade',description:'Informe o tema e o nível de aprendizagem. Revise as adaptações e escolha os recursos mais adequados, sem informar nomes ou dados pessoais dos estudantes.',example:'Crie uma atividade adaptada sobre Vôlei para nível alfabético'}
 ];
 const $=id=>document.getElementById(id);
 const panel=$('rpPipaGuia'), opener=$('rpPipaGuiaAbrir'), input=$('assistenteMensagem');
 if(!panel||!opener||!input)return;
 const title=$('rpPipaGuiaTitulo'),status=$('rpPipaGuiaStatus'),prev=$('rpPipaGuiaAnterior'),next=$('rpPipaGuiaProximo');
 let index=0;
 function clearStatus(){status.textContent='';status.hidden=true;}
 function render(){
  const step=steps[index];
  $('rpPipaGuiaEtapa').textContent='Etapa '+(index+1)+' de '+steps.length;
  title.textContent=step.title;
  $('rpPipaGuiaDescricao').textContent=step.description;
  $('rpPipaGuiaExemplo').textContent=step.example;
  prev.disabled=index===0;
  next.textContent=index===steps.length-1?'Concluir guia':'Próximo';
  clearStatus();
 }
 function close({focus=false,reset=false}={}){
  panel.hidden=true;opener.setAttribute('aria-expanded','false');clearStatus();
  if(reset)index=0;
  if(focus&&!$('assistenteProfessor').hidden)opener.focus();
 }
 function open(){
  const ferramentas=$('rpPipaFerramentas');if(ferramentas)ferramentas.open=true;
  index=0;render();panel.hidden=false;opener.setAttribute('aria-expanded','true');title.focus();
 }
 opener.addEventListener('click',()=>panel.hidden?open():close({focus:true}));
 $('rpPipaGuiaFechar').addEventListener('click',()=>close({focus:true}));
 prev.addEventListener('click',()=>{if(index>0){index--;render();title.focus();}});
 next.addEventListener('click',()=>{
  if(index===steps.length-1){close({focus:true,reset:true});return;}
  index++;render();title.focus();
 });
 $('rpPipaGuiaUsar').addEventListener('click',()=>{
  // Do not overwrite an unfinished message, including dictated text.
  if(input.value.length){status.textContent='Você já tem uma mensagem em edição. Envie ou apague essa mensagem antes de usar o exemplo.';status.hidden=false;return;}
  input.value=steps[index].example;
  close();
  input.focus();
 });
 $('rpBetaPipaGuia')?.addEventListener('click',()=>{abrirAssistenteProfessor();open();});
 for(const event of ['pa-account-session-ending','pa-local-account-change','rp-workspace-loaded']){
  window.addEventListener(event,()=>close({reset:true}));
 }
 new MutationObserver(()=>{if($('assistenteProfessor').hidden)close({reset:true});}).observe($('assistenteProfessor'),{attributes:true,attributeFilter:['hidden']});
})();
