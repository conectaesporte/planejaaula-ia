// Local onboarding and preparation of an optional feedback report. No transmission or storage.
(()=>{
 const $=id=>document.getElementById(id);
 const abrir=()=>{telaUX('rpProgramaBeta');marcarNav('programaBeta');};
 function init(){
  const form=$('rpBetaFeedback'),previa=$('rpBetaPrevia'),relato=$('rpBetaRelato'),status=$('rpBetaStatus');
  if(!form)return;
  const invalidar=()=>{previa.hidden=true;relato.value='';status.textContent='';};
  const limpar=()=>{form.reset();invalidar();};
  $('rpBetaAbrir').addEventListener('click',abrir);
  $('rpBetaAcesso').addEventListener('click',()=>{
   if(!navigator.onLine){$('rpBetaAcessoStatus').textContent='Conecte-se à internet para solicitar acesso à IA.';return;}
   location.assign('./acesso.html');
  });
  form.addEventListener('input',invalidar);
  form.addEventListener('submit',e=>{
   e.preventDefault();invalidar();
   const mensagem=$('rpBetaMensagem').value.trim(),tipo=$('rpBetaTipo').value,nota=$('rpBetaNota').value;
   if(!['Sugestão de melhoria','Problema ou erro','Elogio','Experiência geral'].includes(tipo)||mensagem.length<10||mensagem.length>1200){status.textContent='Escolha o tipo de retorno e escreva entre 10 e 1200 caracteres.';return;}
   const version=document.querySelector('.version')?.textContent.trim()||'Versão desconhecida';
   relato.value=['RedeProf — Relato do programa Beta',version,'Tipo: '+tipo,...(/^[1-5]$/.test(nota)?['Experiência: '+nota+'/5']:[]),'','Relato:',mensagem].join('\n');
   previa.hidden=false;status.textContent='Relato preparado. Confira e escolha como compartilhar. Nada foi enviado.';
   relato.focus();
  });
  $('rpBetaCopiar').addEventListener('click',async()=>{
   if(previa.hidden||!relato.value)return;
   const texto=relato.value;
   try{await navigator.clipboard.writeText(texto);if(relato.value===texto)status.textContent='Relato copiado. Cole no canal combinado com a administração.';}
   catch{if(relato.value===texto){relato.focus();relato.select();status.textContent='Não foi possível copiar automaticamente. Selecione e copie o texto.';}}
  });
  $('rpBetaCompartilhar').hidden=typeof navigator.share!=='function';
  $('rpBetaCompartilhar').addEventListener('click',async()=>{
   if(previa.hidden||!relato.value||typeof navigator.share!=='function')return;
   const texto=relato.value;
   try{await navigator.share({title:'Relato RedeProf Beta',text:texto});if(relato.value===texto)status.textContent='Compartilhamento concluído pelo dispositivo. O RedeProf não confirma o recebimento.';}
   catch(e){if(relato.value===texto)status.textContent=e.name==='AbortError'?'Compartilhamento cancelado.':'Não foi possível compartilhar. Você pode copiar o relato.';}
  });
  $('rpBetaLimpar').addEventListener('click',()=>{limpar();status.textContent='Relato limpo.';$('rpBetaTipo').focus();});
  window.addEventListener('pa-local-account-change',()=>{limpar();$('rpBetaAcessoStatus').textContent='';});
  if(new URLSearchParams(location.search).get('programa')==='beta')abrir();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
