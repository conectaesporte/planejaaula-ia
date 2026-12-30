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
   'minhas classes':'Minhas turmas','quais sao minhas turmas':'Minhas turmas',
   'me mostre minhas turmas':'Minhas turmas','quais turmas tenho':'Minhas turmas',
   'o que eu tenho para hoje':'Minha rotina de hoje','me ajuda a organizar o dia':'Minha rotina de hoje',
   'me ajuda a preparar a semana':'Organizar minha semana','o que falta preparar':'O que devo priorizar?'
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
  m=pedido.match(/^(?:tenho|tem|existe|h[aá])\s+(?:algum(?:a)?\s+)?(?:material|plano|atividade)\s+(?:salv[oa]\s+)?(?:sobre|de)\s+(.+)$/i);
  if(m)return 'Buscar material de '+m[1].trim();
  if(contexto.topico==='material'&&(m=pedido.match(/^e\s+(?:(?:os?\s+)?(?:materiais|planos|atividades)\s+)?(?:sobre|de|do|da)\s+(.+)$/i)))return 'Buscar material de '+m[1];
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
 // Separa pedidos independentes apenas quando cada parte tem uma intenção clara.
 function pedidosCompostos(texto){
  const c=chave(texto);
  if(/\b(?:nao|nunca|cancelar|excluir|apagar|remover)\b/.test(c))return [];
  const tipo=parte=>{
   const x=chave(parte);
   if(/\b(?:buscar|busque|encontrar|encontre|procurar|procure|ache|achar)\b.*\b(?:material|materiais|plano|planos|atividade|atividades)\b/.test(x))return 'Buscar material';
   if(/\b(?:criar|crie|montar|monte|monta|fazer|faca|faz|elaborar|elabore|preparar|prepare|planejar|planeje|quero|preciso)\b.*\b(?:prova|avaliacao|atividade)\b/.test(x))return 'Criar avaliação';
   if(/\b(?:criar|crie|montar|monte|monta|fazer|faca|faz|elaborar|elabore|preparar|prepare|planejar|planeje|quero|preciso)\b.*\b(?:plano|aula)\b/.test(x))return 'Criar plano';
   if(/\b(?:agenda|horarios|compromissos|aulas de hoje|aulas de amanha)\b/.test(x)&&!/\b(?:agendar|marcar|programar)\b/.test(x))return 'Consultar agenda';
   if(/\b(?:comparar|compare)\b.*\b(?:notas|avaliacoes)\b/.test(x))return 'Comparar notas';
   return '';
  };
  const partes=String(texto).trim().split(/\s*(?:;|,?\s+e\s+(?:depois\s+)?|,?\s+depois\s+|,?\s+tamb[eé]m\s+)(?=(?:quero|preciso|consultar|consulte|ver|veja|buscar|busque|encontrar|encontre|procurar|procure|criar|crie|montar|monte|monta|planejar|planeje|preparar|prepare|fazer|faça|faz|elaborar|elabore|comparar|compare)\b)/i);
  if(partes.length>1&&partes.length<=4&&partes.every(p=>tipo(p))){
   return partes.map((comando,i)=>({rotulo:(partes.filter(p=>tipo(p)===tipo(comando)).length>1?'Pedido '+(i+1)+' · ':'')+tipo(comando),comando:comando.trim()}));
  }
  const m=String(texto).trim().match(/^(?:pipa[, ]+)?(?:(?:quero|preciso)\s+)?(?:criar|crie|montar|monte|fazer|faça|elaborar|prepare|preparar)\s+(?:um\s+)?plano(?:\s+de\s+aula)?\s+e\s+(?:uma\s+)?(prova|avaliação|avaliacao|atividade)(?:\s+(.*))?$/i);
  if(!m)return [];
  const complemento=(m[2]||'').trim();
  return [{rotulo:'Criar plano',comando:'Crie um plano de aula'+(complemento?' '+complemento:'')},{rotulo:'Criar avaliação',comando:'Crie uma '+m[1]+(complemento?' '+complemento:'')}];
 }
 // Reconhece abreviações escolares, sem presumir disciplina, turno ou etapa não informados.
 function referenciaTurma(texto,turmas=[],{avulsa=false}={}){
  const original=String(texto||'');
  const corpo=String.raw`([1-9])\s*([º°oª]\s*)?(ano\s*)?(?:(?:do|de|-)?\s*(?:ensino\s+)?(m[eé]dio|fundamental)\s+)?(?:turma\s+)?([A-Za-z])(?=\s|[.,;!?]|$)(?:\s+(?:do|de|-)?\s*(?:ensino\s+)?(m[eé]dio|fundamental)\b)?(?:\s+(?:(?:da|de|do)\s+)?(?:turno\s+(?:da|de|do)?\s*)?(manh[ãa]|tarde|noite)(?=\s|[.,;!?]|$))?`;
  const prefixo=String.raw`(?:\b(?:para|pra|pro|na|da|do)\s+(?:(?:a|o)\s+)?(?:turma\s*(?:(?:do|de)\s+|:\s*)?)?|\bturma\s*(?:(?:do|de)\s+|:\s*)?)`;
  let m=original.match(new RegExp(prefixo+corpo,'i'));
  if(!m&&avulsa)m=original.match(new RegExp('^\\s*'+corpo+'[\\s.,!?]*$','i'));
  if(!m)return null;
  if(!m[2]&&!m[3]&&!/turma/i.test(m[0])&&!new RegExp(m[1]+m[5],'i').test(m[0])&&!avulsa)return null;
  const ano=Number(m[1]),letra=m[5].toUpperCase(),etapa=normalizar(m[4]||m[6]||''),turno=normalizar(m[7]||'');
  const ids=turmas.filter(t=>t&&typeof t.id==='string'&&Number(normalizar(t.serie).match(/^([1-9])(?=\s|[º°oª]|$)/)?.[1])===ano&&normalizar(t.letra)===normalizar(letra)&&(!etapa||normalizar(t.serie).includes(etapa))&&(!turno||normalizar(t.turno)===turno)).map(t=>t.id);
  return {rotulo:ano+'º '+letra+(etapa?' - '+(etapa==='medio'?'Ensino Médio':'Fundamental'):'')+(turno?' - '+turno:''),ids,restante:(original.slice(0,m.index)+' '+original.slice(m.index+m[0].length)).replace(/\s+/g,' ').trim()};
 }
 // Sugestões locais, baseadas apenas em registros disponíveis; nunca cria ou salva um material.
 function personalizar({modo='',disciplina='',turmas=[],aulas=[],materiais=[],hoje='',limite='',rascunhos=0,agendaDisponivel=true,bibliotecaDisponivel=true}={}){
  const apenasTexto=v=>String(v||'').trim().slice(0,65);
  const base=sugestoes({modo});
  const prioridades=[];
  if(agendaDisponivel&&bibliotecaDisponivel&&hoje&&limite){
   const pendentes=aulas.filter(a=>a&&a.estado==='Planejada'&&a.data>=hoje&&a.data<=limite&&a.assunto&&typeof a.id==='string'&&!materiais.some(m=>m.id===a.material))
    .sort((a,b)=>a.data.localeCompare(b.data)||String(a.hora||'').localeCompare(String(b.hora||'')));
   const a=pendentes[0];
   if(a){const t=turmas.find(t=>t.id===a.turma);const classe=t?[t.serie,t.letra].filter(Boolean).join(' '):'';prioridades.push({rotulo:'Preparar: '+apenasTexto(a.assunto)+(classe?' · '+apenasTexto(classe):''),tipo:'aula',id:a.id});}
  }
  if(rascunhos>0)prioridades.push({rotulo:'Retomar rascunhos ('+rascunhos+')',tipo:'rascunhos'});
  if(turmas.length===1&&typeof turmas[0]?.id==='string'){
   const t=turmas[0];prioridades.push({rotulo:(modo==='ia'?'Planejar: ':'Minha turma: ')+apenasTexto([t.serie,t.letra].filter(Boolean).join(' ')),tipo:modo==='ia'?'turma':'centralTurma',id:t.id});
  }
  if(disciplina&&bibliotecaDisponivel)prioridades.push({rotulo:'Materiais de '+apenasTexto(disciplina),tipo:'comando',comando:'Buscar material de '+disciplina});
  if(!prioridades.length)return base;
  const principal=modo==='ia'?{rotulo:'Criar um plano',comando:'Crie um plano de aula'}:{rotulo:'Minha rotina de hoje',comando:'Minha rotina de hoje'};
  return [principal,...prioridades,...base.filter(x=>x.comando!==principal.comando)].slice(0,3);
 }
 // Atalhos só de contexto, e nunca duplicados junto a ações da resposta.
 function sugestoes({topico='',modo='',periodo='',temAcoes=false,emPedido=false}={}){
  if(temAcoes||emPedido)return [];
  if(topico==='agenda'){const outro=periodo==='amanha'?'Agenda de hoje':'Agenda de amanhã';return [{rotulo:outro,comando:outro},{rotulo:'Organizar minha semana',comando:'Organizar minha semana'},{rotulo:'Criar um plano',comando:'Crie um plano de aula'}];}
  if(topico==='material')return [{rotulo:'Buscar outro tema',comando:'Encontrar material'},{rotulo:'Preparar revisão',comando:'Preparar revisão'},{rotulo:'Criar um plano',comando:'Crie um plano de aula'}];
  if(topico==='rotina')return [{rotulo:'Ver agenda',comando:'Agenda de hoje'},{rotulo:'Prioridades da semana',comando:'Prioridades da semana'},{rotulo:'Criar um plano',comando:'Crie um plano de aula'}];
  return (modo==='ia'?['Criar um plano','Criar avaliação','Consultar BNCC']:['Minha rotina de hoje','Resumo da gestão','Minhas turmas']).map(rotulo=>({rotulo,comando:rotulo==='Criar um plano'?'Crie um plano de aula':rotulo}));
 }

 // Apoios pedagógicos, não diagnósticos nem classificação automática de estudantes.
 const APOIOS=Object.freeze([
  {id:'grafismo',rotulo:'Grafismo e reconhecimento visual',opcao:'Leitura simplificada e apoio visual',orientacao:'Use traçados, símbolos e apontamento; sugira imagens, sem alegar gerá-las.'},
  {id:'silabico',rotulo:'Hipótese silábica',opcao:'Leitura simplificada e apoio visual',orientacao:'Use palavras familiares, sílabas e leitura mediada, respeitando a faixa etária.'},
  {id:'alfabetico',rotulo:'Leitura e escrita alfabética',opcao:'Leitura simplificada e apoio visual',orientacao:'Use frases curtas, exemplos e escrita apoiada; preserve conceitos e faixa etária.'},
  {id:'multimodal',rotulo:'Comunicação multimodal',opcao:'Comunicação multimodal',orientacao:'Aceite respostas orais, gestuais, escritas ou visuais conforme o objetivo.'},
  {id:'motora',rotulo:'Participação motora',opcao:'Alternativas de participação motora',orientacao:'Adapte movimentos, espaço, regras e materiais para participação ativa e segura.'},
  {id:'autonomia',rotulo:'Organização e autonomia',opcao:'Atividades graduadas e apoio individual',orientacao:'Divida tarefas em etapas, com pistas graduais, tempo flexível e autonomia.'}
 ].map(Object.freeze));
 function apoiosInclusao(){return APOIOS;}
 function orientacaoInclusao(ids){
  if(!Array.isArray(ids)||!ids.length||ids.some(id=>!APOIOS.some(a=>a.id===id)))return null;
  const apoios=APOIOS.filter(a=>ids.includes(a.id));
  const orientacao='Preserve objetivos. '+apoios.map(a=>a.orientacao).join(' ');
  if(orientacao.length>500)return null;
  const categorias=[...new Set(apoios.map(a=>a.opcao))];
  return {opcao:categorias.length===1?categorias[0]:'Atividades graduadas e apoio individual',orientacao};
 }
 function pedidoInclusao(texto){
  const c=chave(texto);
  if(!c||/\b(?:nao|nunca|cancelar|excluir|apagar|remover)\b/.test(c)||pedidosCompostos(texto).length>1)return null;
  const original=String(texto).trim().replace(/^(?:(?:oi|olá|opa|bom dia|boa tarde|boa noite)[,!: ]+)?pipa\b[,!: ]*/i,'').replace(/\s*,?\s*por favor[.!?]*$/i,'').replace(/[.!?]+$/,'').trim();
  const nivel=/(?:n[ií]vel\s+|hip[oó]tese\s+)?(grafismo|sil[aá]bic[oa]|alfab[eé]tic[oa])/.source;
  const obter=v=>/^grafismo$/.test(normalizar(v))?'grafismo':/^silabic[oa]$/.test(normalizar(v))?'silabico':'alfabetico';
  let m=original.match(/^(?:(?:quero|preciso de)\s+)?(?:criar|crie|fazer|faça|montar|monte|preparar|prepare)\s+(?:um[a]?\s+)?(plano(?:\s+de\s+aula)?|prova|atividade|avalia[cç][aã]o)\s+adaptad[oa](?:\s+(.*))?$/i);
  if(m){
   let resto=(m[2]||'').trim(),apoio='';
   const a=resto.match(new RegExp('^(?:para\\s+(?:o\\s+)?)?'+nivel+'(?=\\s|$)','i'))||resto.match(new RegExp('\\s+para\\s+(?:o\\s+)?'+nivel+'$','i'));
   if(a){apoio=obter(a[1]);resto=(resto.slice(0,a.index)+' '+resto.slice(a.index+a[0].length)).trim();}
   if(resto&&!/^(?:sobre|de)\s+/i.test(resto))return null;
   return {tipo:'novo',modo:/^plano/i.test(m[1])?'plano':'avaliacao',tema:resto.replace(/^(?:sobre|de)\s+/i,'').trim(),apoio};
  }
  m=original.match(/^(?:quero\s+)?(?:adaptar|adapte|simplificar|simplifique)\s+(?:(?:o|a|um|uma|meu|minha)\s+)?(?:material|plano|prova|atividade|avalia[cç][aã]o)\s+(.+)$/i);
  if(m){
   const a=m[1].match(new RegExp('(?:^|\\s+)para\\s+(?:o\\s+)?'+nivel+'$','i'));
   if(a)return {tipo:'existente',busca:m[1].slice(0,a.index).replace(/^(?:de|sobre)\s+/i,'').trim(),apoio:obter(a[1])};
  }
  return null;
 }

 // Indicadores coletivos: não inferir causas, estudantes, habilidades ou diagnósticos.
 function validarIndicadores(registros){
  if(!Array.isArray(registros))return false;
  const ids=new Set();
  return registros.every(r=>{
   if(!r||typeof r!=='object'||!['id','turma','turmaNome','tema','criterio','data'].every(k=>typeof r[k]==='string'&&r[k].trim())||ids.has(r.id))return false;
   if(!/^\d{4}-\d{2}-\d{2}$/.test(r.data)||r.tema.length>150||r.criterio.length>200||!Number.isInteger(r.total)||!Number.isInteger(r.atingiram)||r.total<1||r.total>1000||r.atingiram<0||r.atingiram>r.total)return false;
   ids.add(r.id);return true;
  });
 }
 function analisarIndicador(registros,id){
  if(!validarIndicadores(registros))return null;
  const i=registros.findIndex(r=>r.id===id);if(i<0)return null;
  const r=registros[i],percentual=100*r.atingiram/r.total,pendentes=r.total-r.atingiram;
  // Só compara registros anteriores da mesma turma, conteúdo e critério escritos.
  const anterior=registros.slice(0,i).reverse().find(a=>a.turma===r.turma&&normalizar(a.tema)===normalizar(r.tema)&&normalizar(a.criterio)===normalizar(r.criterio)&&a.data<=r.data);
  const comparacao=anterior?{data:anterior.data,total:anterior.total,atingiram:anterior.atingiram,diferenca:Math.round((percentual-100*anterior.atingiram/anterior.total)*10)/10}:null;
  return {percentual,pendentes,comparacao,finalidade:pendentes?'Recomposição de aprendizagens':'Consolidação e aplicação',
   orientacao:pendentes?'Inicie com sondagem breve para identificar dificuldades reais. Retome o conteúdo com exemplos e tarefas graduadas, ofereça apoios variados, observe a aprendizagem e finalize com nova avaliação formativa usando o mesmo critério. Não presuma causas ou déficits individuais.':'Proponha aprofundamento, aplicação do conteúdo em novos contextos e avaliação formativa para verificar a manutenção da aprendizagem.'};
 }

 // Sugestões locais: apenas registros existentes, janelas explícitas e ações revisáveis.
 function planoCorrespondente(a,t,materiais){
  if(!a||!t||!t.disciplina||!t.serie||!normalizar(a.assunto))return null;
  return materiais.filter(m=>m&&typeof m.id==='string'&&m.id&&m.dados?.modo==='plano'&&normalizar(m.dados.disciplina)===normalizar(t.disciplina)&&m.dados.serie===t.serie&&normalizar(m.dados.conteudo)===normalizar(a.assunto)&&(!m.dados.turmaVinculo||m.dados.turmaVinculo===t.id))
   .sort((x,y)=>Number(y.dados.turmaVinculo===t.id)-Number(x.dados.turmaVinculo===t.id)||String(y.atualizado||'').localeCompare(String(x.atualizado||''))||x.id.localeCompare(y.id))[0]||null;
 }
 function proximasAcoes({turmas=[],aulas=[],materiais=[],indicadores=null,hoje='',limite='',desde='',agendaDisponivel=true,bibliotecaDisponivel=true,turmasDisponiveis=true}={}){
  if(!turmasDisponiveis||!Array.isArray(turmas)||!hoje||!limite||!desde)return [];
  const classes=new Map(turmas.filter(t=>t&&typeof t.id==='string'&&t.id&&t.serie&&t.disciplina).map(t=>[t.id,t]));
  const agenda=[];
  if(agendaDisponivel&&bibliotecaDisponivel&&Array.isArray(aulas)&&Array.isArray(materiais)){
   const ids=new Set(materiais.filter(m=>m&&typeof m.id==='string').map(m=>m.id));
   for(const a of aulas){
    if(!a||typeof a.id!=='string'||!a.id||a.estado!=='Planejada'||typeof a.data!=='string'||a.data<hoje||a.data>limite||!classes.has(a.turma)||typeof a.assunto!=='string'||!a.assunto.trim()||ids.has(a.material))continue;
    const m=a.material?null:planoCorrespondente(a,classes.get(a.turma),materiais);
    agenda.push({tipo:a.material?'vinculo':m?'reutilizar':'preparar',id:a.id,turma:a.turma,tema:a.assunto,data:a.data,hora:String(a.hora||''),material:m?.id||'',materialAnterior:a.material||''});
   }
   agenda.sort((x,y)=>x.data.localeCompare(y.data)||x.hora.localeCompare(y.hora)||x.id.localeCompare(y.id));
  }
  const recuperacao=[];
  if(validarIndicadores(indicadores)){
   const ultimos=new Map();
   for(const r of indicadores){
    if(!classes.has(r.turma)||r.data>hoje)continue;
    const k=JSON.stringify([r.turma,normalizar(r.tema),normalizar(r.criterio)]),anterior=ultimos.get(k);
    if(!anterior||r.data>=anterior.data)ultimos.set(k,r);
   }
   const turmasVistas=new Set();
   for(const r of [...ultimos.values()].sort((x,y)=>y.data.localeCompare(x.data))){
    if(r.data<desde||r.atingiram>=r.total||turmasVistas.has(r.turma))continue;
    turmasVistas.add(r.turma);recuperacao.push({tipo:'recuperacao',id:r.id,turma:r.turma,tema:r.tema,data:r.data});
   }
  }
  // Até três aulas e uma recuperação; sem esconder a recuperação quando há muita agenda.
  return [...agenda.filter(x=>x.data===hoje).slice(0,3),...recuperacao.slice(0,1),...agenda.filter(x=>x.data!==hoje).slice(0,Math.max(0,3-agenda.filter(x=>x.data===hoje).length)),...(!agenda.length?recuperacao.slice(1,4):[])].slice(0,4);
 }
 // Contexto de turma: só comandos explícitos ou continuações inequívocas.
 function acaoTurma(texto,topico=''){
  const c=chave(texto);
  if(/^(?:minha turma de trabalho|escolher turma de trabalho|trocar turma de trabalho|qual turma estou usando)$/.test(c))return 'selecionar';
  if(/^(?:agenda (?:desta|da) turma|aulas (?:desta|da) turma)(?: (?:hoje|amanha|esta semana))?$/.test(c)){
   return /\bamanha$/.test(c)?'amanha':/\bhoje$/.test(c)?'hoje':'semana';
  }
  if(/^(?:acompanhar aprendizagem (?:desta|da) turma|como esta a aprendizagem (?:desta|da) turma|conteudos trabalhados (?:desta|da) turma|revisar aprendizagem (?:desta|da) turma)$/.test(c))return 'aprendizagem';
  if(/^(?:materiais (?:desta|da) turma|biblioteca (?:desta|da) turma)$/.test(c))return 'materiais';
  if(/^(?:planejar (?:para )?(?:esta|a) turma|preparar aula (?:para )?(?:esta|a) turma)$/.test(c))return 'planejar';
  if(/^(?:preparar (?:a )?proxima aula (?:desta|da) turma)$/.test(c))return 'proxima';
  if((topico==='agenda'||topico==='materiais')&&/^e (?:os )?materiais$/.test(c))return 'materiais';
  if((topico==='agenda'||topico==='materiais')&&/^e (?:a )?agenda$/.test(c))return 'semana';
  if(topico==='agenda'&&/^e (?:amanha|hoje|esta semana)$/.test(c))return c==='e amanha'?'amanha':c==='e hoje'?'hoje':'semana';
  return null;
 }
 function materiaisTurma(turma,registros=[]){
  if(!turma?.id||!turma.disciplina||!turma.serie||!Array.isArray(registros))return [];
  return registros.flatMap(m=>{
   const d=m?.dados;if(!m?.id||!d||normalizar(d.disciplina)!==normalizar(turma.disciplina)||d.serie!==turma.serie)return [];
   if(d.turmaVinculo&&d.turmaVinculo!==turma.id)return [];
   if(!d.turmaVinculo&&String(d.turmaIdentificacao||'').trim())return [];
   return [{id:m.id,vinculado:d.turmaVinculo===turma.id,titulo:String(d.conteudo||'Material salvo'),atualizado:String(m.atualizado||'')}];
  }).sort((a,b)=>Number(b.vinculado)-Number(a.vinculado)||b.atualizado.localeCompare(a.atualizado));
 }
 // Summarize only explicitly recorded diary topics. No student data or observations.
 function acompanhamentoTurma(t,indicadores,materiais,desde,hoje){
  const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
  if(!t?.id||!validDate(desde)||!validDate(hoje)||desde>hoje)return null;
  const diario=t.diarioRP??[],validDiary=x=>x&&typeof x.id==='string'&&x.id&&validDate(x.data)&&typeof x.conteudo==='string'&&x.conteudo.trim().length>0&&x.conteudo.trim().length<=150;
  const diaryOk=Array.isArray(diario)&&diario.every(validDiary);
  const indicatorOk=validarIndicadores(indicadores),libraryOk=Array.isArray(materiais);
  const recent=diaryOk?diario.filter(x=>x.data>=desde&&x.data<=hoje):[];
  const topics=new Map();
  for(const d of [...recent].sort((a,b)=>b.data.localeCompare(a.data)||a.id.localeCompare(b.id))){
   const key=normalizar(d.conteudo);if(!topics.has(key))topics.set(key,{id:d.id,tema:d.conteudo.trim(),data:d.data});
  }
  const result=[...topics.values()].slice(0,3).map(x=>{
   const key=normalizar(x.tema);
   const match=indicatorOk?indicadores.filter(r=>r.turma===t.id&&normalizar(r.tema)===key&&validDate(r.data)&&r.data>=x.data&&r.data<=hoje).sort((a,b)=>b.data.localeCompare(a.data))[0]:null;
   const material=libraryOk?materiais.filter(m=>m?.id&&m.dados?.modo==='avaliacao'&&m.dados.turmaVinculo===t.id&&m.dados.serie===t.serie&&normalizar(m.dados.disciplina)===normalizar(t.disciplina)&&normalizar(m.dados.conteudo)===key).sort((a,b)=>String(b.atualizado||'').localeCompare(String(a.atualizado||'')))[0]:null;
   return {...x,indicador:match?{id:match.id,data:match.data,total:match.total,atingiram:match.atingiram}:null,material:material?.id||''};
  });
  return {diaryOk,indicatorOk,libraryOk,registros:recent.length,temas:topics.size,itens:result};
 }

 // Extrai somente uma disciplina inequívoca, sem confundir tema com componente.
 function extrairDisciplina(texto,opcoes=[],{avulsa=false}={}){
  const original=String(texto??'');
  const aliases={ef:'educacao fisica','ed fisica':'educacao fisica','ed. fisica':'educacao fisica','portugues':'lingua portuguesa'};
  const chaveNome=v=>normalizar(v).replace(/[.!?]+$/,'').trim();
  const nome=v=>{const k=chaveNome(v);return opcoes.find(o=>chaveNome(o)===(aliases[k]||k))||'';};
  const achados=[];let invalida=false;
  const adicionar=(inicio,fim,valor)=>{if(!achados.some(a=>inicio<a.fim&&fim>a.inicio))achados.push({inicio,fim,valor});};
  // Campos rotulados têm precedência e valores desconhecidos exigem esclarecimento.
  const r=/\b(?:disciplina|componente curricular)\b\s*(?:de\s+|[:=]\s*)?([^,;\n]+?)(?=,|;|\n|\s+(?:sobre|para|com|conte[uú]do|tema|dura[cç][aã]o|\d+\s*[º°oª]?\s*ano)\b|$)/gi;
  for(const m of original.matchAll(r)){const v=nome(m[1]);if(!v)invalida=true;adicionar(m.index,m.index+m[0].length,v);}
  // Ex.: Matemática, frações, 6º ano; Jogos cooperativos, Educação Física, 50 minutos.
  for(const m of original.matchAll(/[^,;\n]+/g)){
   const v=nome(m[0]);if(v&&(avulsa||/[,;\n]/.test(original)))adicionar(m.index,m.index+m[0].length,v);
  }
  // Ex.: plano de aula de Educação Física sobre vôlei; prova de Matemática sobre frações.
  // A palavra sobre delimita o tema; não adivinhar em frases como 'história do esporte'.
  for(const m of original.matchAll(/(?:^|\b(?:plano(?:\s+de\s+aula)?|aula|prova|atividade|avalia[cç][aã]o)\s+)(?:de|em)\s+([^,;\n]+?)\s+(?=sobre\s+)/gi)){
   const v=nome(m[1]);if(v){const ini=m.index+m[0].lastIndexOf(m[1]);const prefixo=m[0].slice(0,m[0].lastIndexOf(m[1]));const pre=prefixo.match(/(?:de|em)\s+$/i);adicionar(ini-(pre?.[0].length||0),m.index+m[0].length,v);}
  }
  const antesSobre=original.match(/^\s*([^,;\n]+?)\s+(?=sobre\s+)/i);
  if(antesSobre){const v=nome(antesSobre[1]);if(v)adicionar(antesSobre.index,antesSobre.index+antesSobre[0].length,v);}
  // Após a pergunta de disciplina, aceitar resposta curta, inclusive 'vai ser Matemática'.
  if(avulsa&&!achados.length){const v=nome(original.replace(/^\s*(?:e|vai ser|ser[aá]|use)\s+/i,''));if(v)adicionar(0,original.length,v);}
  const encontradas=[...new Set(achados.map(a=>a.valor).filter(Boolean))];
  if(!achados.length)return {status:'ausente',restante:original};
  let restante=original;
  for(const a of achados.sort((a,b)=>b.inicio-a.inicio))restante=restante.slice(0,a.inicio)+' '+restante.slice(a.fim);
  restante=restante.replace(/([,;])\s*[,;]+/g,'$1').replace(/^[\s,;]+|[\s,;]+$/g,'').trim();
  if(invalida)return {status:'invalida',restante};
  if(encontradas.length>1)return {status:'conflito',restante};
  return {status:'encontrada',disciplina:encontradas[0],restante};
 }
 const api=Object.freeze({extrairDisciplina,acompanhamentoTurma,acaoTurma,materiaisTurma,chave,interpretar,agendamento,pedidosCompostos,referenciaTurma,personalizar,sugestoes,apoiosInclusao,orientacaoInclusao,pedidoInclusao,validarIndicadores,analisarIndicador,proximasAcoes});
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.PipaDialogo=api;
})(typeof globalThis!=='undefined'?globalThis:this);
