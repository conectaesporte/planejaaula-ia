// Regras locais, determinísticas: sem IA externa e sem enviar dados do professor.
(function(root){
 'use strict';
 const normalizar = valor => String(valor ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
 function chave(texto){
  return normalizar(texto).replace(/^(?:(?:oi|ola|opa|bom dia|boa tarde|boa noite)[,!: ]+)?pipa\b[,!: ]*/,'')
   .replace(/\b(?:por favor|pfv)\b/g,' ').replace(/[.!?]+$/,'').replace(/\s+/g,' ').trim();
 }
 // Apenas interpretações inequívocas, sem alterar conteúdo de tema ou resposta de formulário.
 function interpretar(texto, contexto={}){
  const c=chave(texto);
  if(!c)return null;
  if(/\b(?:e|tambem)\s+(?:quero|preciso|compare|comparar|consultar|criar|revisar|planejar|ver|buscar)\b/.test(c))return null;
  if(/\b(?:nao|nunca|cancelar|excluir|apagar|remover)\b/.test(c))return null;
  const aliases={
   'oq tenho hj':'O que tenho hoje?', 'o q tenho hj':'O que tenho hoje?', 'oq tenho hoje':'O que tenho hoje?',
   'aulas de hj':'Aulas de hoje', 'agenda de hj':'Agenda de hoje','minha agenda hj':'Agenda de hoje',
   'minha rotina hj':'Minha rotina de hoje','rotina hj':'Minha rotina de hoje',
   'minhas pendencias':'O que devo priorizar?', 'o que esta pendente':'O que devo priorizar?',
   'o que preciso preparar':'O que devo priorizar?', 'o que tenho que fazer hoje':'Minha rotina de hoje',
   'o que preciso fazer hoje':'Minha rotina de hoje', 'me ajude a organizar meu dia':'Minha rotina de hoje',
   'organiza minha semana':'Organizar minha semana','organize minha semana':'Organizar minha semana',
   'organizar minha semana':'Organizar minha semana','planejar a semana':'Organizar minha semana',
   'relatorio do mes':'Relatório mensal','relatorio da semana':'Relatório semanal',
   'meus materiais':'Encontrar material','cade meus materiais':'Encontrar material',
   'minha biblioteca':'Encontrar material','buscar materiais':'Encontrar material','encontrar materiais':'Encontrar material',
   'ver meus materiais':'Encontrar material','mostre meus materiais':'Encontrar material',
   'criar prova':'Criar avaliação','montar prova':'Criar avaliação','fazer plano':'Criar plano de aula',
   'minhas classes':'Minhas turmas','quais sao minhas turmas':'Minhas turmas'
  };
  if(Object.hasOwn(aliases,c))return aliases[c];
  // Retoma o assunto de uma consulta à agenda sem exigir o comando todo de novo.
  if(contexto.topico==='agenda'||contexto.topico==='rotina'){
   if(/^(?:e\s+)?(?:amanha|amanha cedo)$/.test(c))return 'Agenda de amanhã';
   if(/^(?:e\s+)?(?:hoje|hj)$/.test(c))return 'Agenda de hoje';
   if(/^(?:e\s+)?(?:esta semana|nessa semana|nos proximos dias|proximos sete dias)$/.test(c))return 'Agenda dos próximos sete dias';
  }
  if(/^(?:e\s+)?(?:para\s+)?amanha$/.test(c))return 'Agenda de amanhã';
  if(/\b(?:rotina|tarefas|prioridades|o que (?:tenho|preciso) (?:que )?fazer)\b/.test(c)&&/\b(?:hoje|hj|meu dia)\b/.test(c))return 'Minha rotina de hoje';
  if(/^(?:me (?:mostre|diga|fala|fale)|quais (?:sao|serao)|qual|o que|que|tenho|tem|quantas|quantos|como esta|como ta|ver|consultar|mostrar)\b/.test(c)&&
    /\b(?:agenda|aulas?|horarios?|compromissos?|tenho|programado)\b/.test(c)&&!/\b(?:agendar|marcar|criar|preparar|plano|material|atividade|avaliacao)\b/.test(c)){
   return /\bamanha\b/.test(c)?'Agenda de amanhã':/\b(?:hoje|hj)\b/.test(c)?'Agenda de hoje':'Agenda dos próximos sete dias';
  }
  // Captura o texto original do tema; não reescreve o conteúdo do professor.
  let pedido=String(texto).trim().replace(/^(?:(?:oi|olá|opa|bom dia|boa tarde|boa noite)[,!: ]+)?pipa\b[,!: ]*/i,'').replace(/\s*,?\s*por favor[.!?]*$/i,'');
  let m=pedido.match(/^(?:(?:quero|preciso de|vamos)\s+)?(?:planejar|planeje|planeja|organizar|montar|monta|preparar|prepare)\s+(?:uma\s+)?aula\s*(?:(?:sobre|de)\s+)?(.*)$/i);
  if(m)return 'Crie um plano de aula'+(m[1].trim()?' sobre '+m[1].trim():'');
  m=pedido.match(/^(?:monta|faz|elabora|prepara)\s+(?:uma\s+)?(prova|atividade|avaliação|avaliacao)(\b.*)$/i);
  if(m)return 'Crie uma '+m[1]+m[2];
  m=pedido.match(/^(?:procura|busca|acha|cadê|cade|me mostra|me mostre|mostre)\s+(?:(?:o|a|um|uma|meu|minha|meus|minhas)\s+)?(?:materia(?:l|is)|planos?|atividades?)\s*(?:(?:sobre|de|do|da)\s+)?(.*)$/i);
  if(m)return 'Buscar material'+(m[1].trim()?' de '+m[1].trim():'');
  if(contexto.topico==='material'&&(m=pedido.match(/^e\s+(?:sobre|de|do|da)\s+(.+)$/i)))return 'Buscar material de '+m[1];
  return null;
 }
 // Interpreta data/hora somente quando explicitadas; nenhum registro é salvo aqui.
 function agendamento(texto){
  const c=chave(texto);
  if(/\b(?:nao|nunca|excluir|apagar|cancelar)\b/.test(c))return null;
  const original=String(texto).trim().replace(/^(?:(?:oi|olá|opa)[,!: ]+)?pipa\b[,!: ]*/i,'').replace(/\s*,?\s*por favor[.!?]*$/i,'');
  const m=original.match(/^(?:(?:quero|preciso|vamos)\s+)?(?:agendar|agende|marcar|marque|programar|programe)\s+(?:uma\s+)?aula(?:\s+(.*))?[.!?]*$/i);
  if(!m)return null;
  let assunto=(m[1]||'').trim().replace(/[.!?]+$/,'');
  let dia='',hora;
  const h=assunto.match(/\s+(?:às|as)\s+(\d{1,2})(?:h(?:([0-5]\d))?|:([0-5]\d))?\s*$/i);
  if(h&&Number(h[1])<=23){hora=String(Number(h[1])).padStart(2,'0')+':'+(h[2]||h[3]||'00');assunto=assunto.slice(0,h.index).trim();}
  const d=assunto.match(/(?:^|\s)(hoje|amanh[ãa])$/i);
  if(d){dia=normalizar(d[1]);assunto=assunto.slice(0,d.index).trim();}
  assunto=assunto.replace(/^(?:sobre|de)\s+/i,'').trim();
  return {assunto,dia,hora};
 }
 // Atalhos só de contexto, e nunca duplicados junto a ações da resposta.
 function sugestoes({topico='',modo='',periodo='',temAcoes=false,emPedido=false}={}){
  if(temAcoes||emPedido)return [];
  if(topico==='agenda'){const outro=periodo==='amanha'?'Agenda de hoje':'Agenda de amanhã';return [{rotulo:outro,comando:outro},{rotulo:'Organizar minha semana',comando:'Organizar minha semana'},{rotulo:'Criar um plano',comando:'Crie um plano de aula'}];}
  if(topico==='material')return [{rotulo:'Buscar outro tema',comando:'Encontrar material'},{rotulo:'Preparar revisão',comando:'Preparar revisão'},{rotulo:'Criar um plano',comando:'Crie um plano de aula'}];
  if(topico==='rotina')return [{rotulo:'Ver agenda',comando:'Agenda de hoje'},{rotulo:'Prioridades da semana',comando:'Prioridades da semana'},{rotulo:'Criar um plano',comando:'Crie um plano de aula'}];
  return (modo==='ia'?['Criar um plano','Criar avaliação','Consultar BNCC']:['Minha rotina de hoje','Resumo da gestão','Minhas turmas']).map(rotulo=>({rotulo,comando:rotulo==='Criar um plano'?'Crie um plano de aula':rotulo}));
 }
 const api=Object.freeze({chave,interpretar,agendamento,sugestoes});
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.PipaDialogo=api;
})(typeof globalThis!=='undefined'?globalThis:this);
