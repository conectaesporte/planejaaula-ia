// Memória pedagógica local e opcional. Não registra mensagens, temas ou dados de estudantes.
(function(root){
 'use strict';
 const SUFIXO=':pipa-memoria-v1', MAX=96, LIMITE=90*86400000;
 const comandos=Object.freeze({
  agenda:{rotulo:'Consultar minha agenda',comando:'Agenda de hoje',modo:'gestao'},
  semana:{rotulo:'Organizar minha semana',comando:'Organizar minha semana',modo:'gestao'},
  gestao:{rotulo:'Resumo da gestão',comando:'Resumo da gestão',modo:'gestao'},
  materiais:{rotulo:'Encontrar material',comando:'Encontrar material',modo:'ambos'},
  plano:{rotulo:'Criar um plano',comando:'Crie um plano de aula',modo:'ia'},
  avaliacao:{rotulo:'Criar avaliação',comando:'Criar avaliação',modo:'ia'},
  bncc:{rotulo:'Consultar BNCC',comando:'Consultar BNCC',modo:'ia'}
 });
 const texto=(v,max)=>typeof v==='string'&&v.trim()&&v.length<=max?v:'';
 const inteiro=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
 function contexto(d){
  if(!d||!['plano','avaliacao'].includes(d.modo)||!texto(d.disciplina,100)||!texto(d.serie,100))return null;
  return {modo:d.modo,disciplina:d.disciplina,serie:d.serie,turmaId:texto(d.turmaId,160)};
 }
 function modelo(d){
  if(!d||!inteiro(d.objetivas,0,10)||!inteiro(d.discursivas,0,10)||!d.objetivas&&!d.discursivas||
   !['Fácil','Média','Avançada','Mista'].includes(d.dificuldade)||typeof d.avValor!=='number'||!Number.isFinite(d.avValor)||d.avValor<.01||d.avValor>100)return null;
  return {objetivas:d.objetivas,discursivas:d.discursivas,dificuldade:d.dificuldade,avValor:d.avValor};
 }
 function evento(e,agora){
  if(!e||!Number.isFinite(e.at)||e.at>agora||agora-e.at>LIMITE)return null;
  if(e.tipo==='rotina'&&Object.hasOwn(comandos,e.acao)&&/^\d{4}-\d\d-\d\d$/.test(e.dia))return {tipo:'rotina',acao:e.acao,dia:e.dia,at:e.at};
  if(e.tipo!=='escolha')return null;
  const c=contexto(e);
  if(!c||!inteiro(e.duracao,10,300))return null;
  return {tipo:'escolha',...c,duracao:e.duracao,config:c.modo==='avaliacao'?modelo(e.config):null,at:e.at};
 }
 const vazio=()=>({ativo:false,eventos:[]});
 function chave(conta){
  if(typeof conta!=='string'||!/^planejaaula-rascunho-v1:(?:visitante|conta:.+)$/.test(conta))throw Error('Conta inválida.');
  return conta+SUFIXO;
 }
 function ler(storage,conta,agora=Date.now()){
  try{
   const raw=storage.getItem(chave(conta));if(raw===null)return vazio();
   const s=JSON.parse(raw);
   if(!s||typeof s.ativo!=='boolean'||!Array.isArray(s.eventos))throw Error();
   return {ativo:s.ativo,eventos:s.eventos.map(e=>evento(e,agora)).filter(Boolean).slice(-MAX)};
  }catch{return {...vazio(),indisponivel:true};}
 }
 function salvar(storage,conta,s){storage.setItem(chave(conta),JSON.stringify({ativo:s.ativo,eventos:s.eventos.slice(-MAX)}));return s;}
 function ativar(storage,conta,ativo){
  const s=ler(storage,conta);if(s.indisponivel)throw Error('Memória indisponível');
  // Desativar pausa novas observações e todas as sugestões aprendidas.
  return salvar(storage,conta,{ativo:!!ativo,eventos:s.eventos});
 }
 function limpar(storage,conta){
  const s=ler(storage,conta);return salvar(storage,conta,{ativo:s.ativo,eventos:[]});
 }
 function gravar(storage,conta,d,agora=Date.now()){
  const s=ler(storage,conta,agora);if(!s.ativo||s.indisponivel)return false;
  const e=evento({...d,at:agora},agora);if(!e)return false;
  if(e.tipo==='rotina'&&s.eventos.some(x=>x.tipo==='rotina'&&x.acao===e.acao&&x.dia===e.dia))return false;
  try{salvar(storage,conta,{ativo:true,eventos:[...s.eventos,e]});return true;}catch{return false;}
 }
 // Exige duas observações e maioria inequívoca; empates ou mudanças recentes não viram hábito.
 function frequente(lista,fn){
  const m=new Map();
  for(const x of lista){const v=fn(x);if(v==null)continue;const k=JSON.stringify(v),a=m.get(k)||{valor:v,n:0};a.n++;m.set(k,a);}
  const ordenados=[...m.values()].sort((a,b)=>b.n-a.n);const a=ordenados[0];
  return a&&a.n>=2&&(!ordenados[1]||a.n>ordenados[1].n)&&a.n>lista.length/2?a:null;
 }
 function sugerir(s,d){
  const c=contexto(d);if(!s?.ativo||!c)return {};
  const base=s.eventos.filter(e=>e.tipo==='escolha'&&e.modo===c.modo&&e.disciplina===c.disciplina&&e.serie===c.serie);
  // Uma turma nunca aprende com outra. Sem vínculo, só observa escolhas sem turma.
  const lista=base.filter(e=>e.turmaId===c.turmaId).slice(-8);
  return {duracao:frequente(lista,e=>e.duracao)?.valor??null,config:frequente(lista,e=>e.config)?.valor??null};
 }
 function atalho(s,modo,{agendaDisponivel=true,bibliotecaDisponivel=true}={}){
  if(!s?.ativo)return null;
  const lista=s.eventos.filter(e=>e.tipo==='rotina'&&Object.hasOwn(comandos,e.acao)).filter(e=>{
   const a=comandos[e.acao];return (a.modo===modo||a.modo==='ambos')&&(!['agenda','semana','gestao'].includes(e.acao)||agendaDisponivel)&&(e.acao!=='materiais'||bibliotecaDisponivel);
  });
  const a=frequente(lista,e=>e.acao);
  if(!a)return null;
  return {...comandos[a.valor],tipo:'comando'};
 }
 function acao(comando){
  const c=String(comando||'');
  if(/^(?:agenda de hoje|agenda de amanha|agenda dos proximos sete dias|minha rotina de hoje|rotina de hoje|prioridades de hoje)$/.test(c))return 'agenda';
  if(/^(?:organizar minha semana|organizar semana|rotina semanal|prioridades da semana)$/.test(c))return 'semana';
  if(/^(?:resumo da gestao|resumo das turmas|painel pedagogico)$/.test(c))return 'gestao';
  if(/^(?:encontrar|buscar) materia(?:l|is)(?:\s+.+)?$/.test(c))return 'materiais';
  if(/^(?:consultar bncc|habilidades da bncc|consulta curricular)$/.test(c))return 'bncc';
  return '';
 }
 // Preferências explícitas, limitadas aos campos configuráveis (nunca conteúdo livre).
 function preferencia(c){
  c=String(c||'');
  let m=c.match(/^(?:prefiro (?:aulas? de|aulas? com)|lembre que minhas aulas (?:duram|tem)|minha duracao preferida e) (\d{1,3}) minutos?$/);
  if(m){const n=Number(m[1]);return {campo:'duracao',valor:inteiro(n,10,300)?n:null};}
  m=c.match(/^(?:prefiro (?:a metodologia |metodologia )?|lembre que minha metodologia preferida e )(.+)$/);
  if(m){const metodos={'expositiva dialogada':'Expositiva dialogada','aprendizagem colaborativa':'Aprendizagem colaborativa','aprendizagem baseada em problemas':'Aprendizagem baseada em problemas','pratica orientada':'Prática orientada'};if(Object.hasOwn(metodos,m[1]))return {campo:'metodologia',valor:metodos[m[1]]};}
  m=c.match(/^(?:prefiro (?:avaliacoes? no formato |avaliacoes? de |o formato )|lembre que meu formato habitual e )(.+)$/);
  if(m){const formatos={prova:'Prova','atividade de revisao':'Atividade de revisão',simulado:'Simulado'};if(Object.hasOwn(formatos,m[1]))return {campo:'formato',valor:formatos[m[1]]};}
  return null;
 }
 function descrever(s,turmas=[]){
  if(!s?.ativo)return [];
  const grupos=new Map();
  for(const e of s.eventos.filter(e=>e.tipo==='escolha')){
   const c=contexto(e),t=turmas.find(t=>t.id===c.turmaId&&t.serie===c.serie&&t.disciplina===c.disciplina);
   if(c.turmaId&&!t)continue;
   grupos.set(JSON.stringify(c),{c,t});
  }
  const saida=[];
  for(const {c,t} of grupos.values()){
   const p=sugerir(s,c),nome=[c.disciplina,c.serie,t?.letra,t?.turno,c.modo==='avaliacao'?'Avaliação':'Plano'].filter(Boolean).join(' · ');
   if(p.duracao||p.config)saida.push(nome+': '+[p.duracao?p.duracao+' min':'',p.config?p.config.objetivas+' objetivas + '+p.config.discursivas+' discursivas, '+p.config.dificuldade+', valor '+p.config.avValor:''].filter(Boolean).join('; '));
  }
  return saida.slice(-10).reverse();
 }

 // Preferências manuais por turma: apenas campos enumerados e identidade da turma.
 const CAMPOS=['duracao','metodologia','formato'];
 function validarPreferencias(p){
  const n=Number(p?.duracao);
  return {duracao:inteiro(n,10,300)?n:null,
   metodologia:['Expositiva dialogada','Aprendizagem colaborativa','Aprendizagem baseada em problemas','Prática orientada'].includes(p?.metodologia)?p.metodologia:'',
   formato:['Prova','Atividade de revisão','Simulado'].includes(p?.formato)?p.formato:''};
 }
 function identidadeTurma(t){
  if(!t||!texto(t.id,160)||!texto(t.disciplina,100)||!texto(t.serie,100))return null;
  return {id:t.id,disciplina:t.disciplina,serie:t.serie};
 }
 function chaveTurmas(conta){return chave(conta)+':preferencias-turmas-v1';}
 function lerTurmas(storage,conta){
  const raw=storage.getItem(chaveTurmas(conta));if(raw===null)return [];
  const a=JSON.parse(raw);if(!Array.isArray(a)||a.length>120)throw Error('Preferências de turmas indisponíveis.');
  return a.map(x=>{const t=identidadeTurma(x);if(!t)throw Error('Preferência inválida.');return {...t,preferencias:validarPreferencias(x.preferencias)};});
 }
 function preferenciaTurma(storage,conta,t){
  const i=identidadeTurma(t);if(!i)return validarPreferencias(null);
  try{return lerTurmas(storage,conta).find(x=>x.id===i.id&&x.serie===i.serie&&x.disciplina===i.disciplina)?.preferencias||validarPreferencias(null);}
  catch{return {...validarPreferencias(null),indisponivel:true};}
 }
 function salvarPreferenciaTurma(storage,conta,t,p){
  const i=identidadeTurma(t);if(!i)throw Error('Turma inválida.');
  const v=validarPreferencias(p),lista=lerTurmas(storage,conta).filter(x=>x.id!==i.id);
  if(CAMPOS.some(k=>v[k]))lista.push({...i,preferencias:v});
  if(lista.length>120)throw Error('Limite de preferências por turma.');
  storage.setItem(chaveTurmas(conta),JSON.stringify(lista));return v;
 }
 function combinarPreferencias(geral,turma){
  const g=validarPreferencias(geral),t=validarPreferencias(turma),valores={},origens={};
  for(const k of CAMPOS){valores[k]=t[k]||g[k];origens[k]=t[k]?'turma':g[k]?'geral':'';}
  return {...valores,origens};
 }
 // Recomendação textual: nunca sugere material de outra turma, mesmo da mesma série.
 function recomendarMaterial(a,t,registros=[]){
  if(!a||!t||a.turma!==t.id)return null;
  const palavras=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().split(/\W+/).filter(x=>x.length>=4);
  const termos=[...new Set(palavras(a.assunto))];if(!termos.length)return null;
  const candidatos=registros.filter(m=>m?.dados?.modo==='plano'&&m.dados.disciplina===t.disciplina&&m.dados.serie===t.serie&&(!m.dados.turmaVinculo||m.dados.turmaVinculo===t.id))
   .map(m=>({m,p:termos.filter(w=>palavras(m.dados.conteudo).includes(w)).length,vinculo:m.dados.turmaVinculo===t.id})).filter(x=>x.p>0)
   .sort((a,b)=>b.p-a.p||Number(b.vinculo)-Number(a.vinculo));
  return candidatos[0]?.m||null;
 }
 const api=Object.freeze({ler,ativar,limpar,gravar,sugerir,atalho,acao,preferencia,descrever,validarPreferencias,preferenciaTurma,salvarPreferenciaTurma,combinarPreferencias,recomendarMaterial});
 if(typeof module==='object'&&module.exports)module.exports=api;else root.PipaMemoria=api;
})(typeof globalThis!=='undefined'?globalThis:this);
