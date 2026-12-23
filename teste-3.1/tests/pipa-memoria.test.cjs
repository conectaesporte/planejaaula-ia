const {test}=require('node:test');
const assert=require('node:assert/strict');
const M=require('../modules/pipa-memoria.js');
const A='planejaaula-rascunho-v1:conta:qa-a', B='planejaaula-rascunho-v1:conta:qa-b', V='planejaaula-rascunho-v1:visitante';
const store=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}};
const C={modo:'plano',disciplina:'Educação Física',serie:'2º ano - Ensino Médio',turmaId:'qa-g'};
const cfg={objetivas:6,discursivas:2,dificuldade:'Fácil',avValor:10};
const observar=(s,c,d=50,conta=A,agora=Date.now())=>M.gravar(s,conta,{tipo:'escolha',...c,duracao:d,config:c.modo==='avaliacao'?cfg:null,tema:'não deve ser guardado',alunos:['fictício']},agora);
test('aprendizado é opt-in e separado por conta e visitante',()=>{
 const s=store();assert.equal(M.ler(s,A).ativo,false);assert.equal(observar(s,C),false);
 M.ativar(s,A,true);observar(s,C,60);observar(s,C,60);
 assert.equal(M.sugerir(M.ler(s,A),C).duracao,60);
 for(const conta of [B,V]){assert.equal(M.ler(s,conta).ativo,false);assert.deepEqual(M.sugerir(M.ler(s,conta),C),{});}
 const raw=s.getItem(A+':pipa-memoria-v1');assert.ok(!raw.includes('não deve')&&!raw.includes('fictício')&&!raw.includes('tema'));
});
test('mesma disciplina, turma, série e tipo de material; não usa padrão de outra turma',()=>{
 const s=store();M.ativar(s,A,true);observar(s,C,60);observar(s,C,60);
 for(const d of [{...C,turmaId:'qa-h'},{...C,turmaId:''},{...C,disciplina:'Matemática'},{...C,serie:'1º ano - Ensino Médio'},{...C,modo:'avaliacao'}])
  assert.equal(M.sugerir(M.ler(s,A),d).duracao,null);
 const aval={...C,modo:'avaliacao'};observar(s,aval,90);observar(s,aval,90);
 assert.deepEqual(M.sugerir(M.ler(s,A),aval),{duracao:90,config:cfg});
 assert.equal(M.sugerir(M.ler(s,A),C).config,null);
});
test('não transforma uma escolha ou empate em hábito e se adapta às mudanças',()=>{
 const s=store();M.ativar(s,A,true);observar(s,C,45);assert.equal(M.sugerir(M.ler(s,A),C).duracao,null);
 observar(s,C,50);assert.equal(M.sugerir(M.ler(s,A),C).duracao,null);
 observar(s,C,50);assert.equal(M.sugerir(M.ler(s,A),C).duracao,50);
 for(let i=0;i<5;i++)observar(s,C,90);
 assert.equal(M.sugerir(M.ler(s,A),C).duracao,90);
});
test('pausar impede sugestões e gravações; apagar não altera preferências ou biblioteca',()=>{
 const s=store();M.ativar(s,A,true);observar(s,C);observar(s,C);
 s.setItem(A+':pipa-preferencias-v1','{"duracao":60}');s.setItem('biblioteca','intacta');
 M.ativar(s,A,false);assert.equal(observar(s,C),false);
 assert.deepEqual(M.sugerir(M.ler(s,A),C),{});M.ativar(s,A,true);
 assert.equal(M.sugerir(M.ler(s,A),C).duracao,50);
 M.limpar(s,A);assert.deepEqual(M.ler(s,A),{ativo:true,eventos:[]});
 assert.equal(s.getItem(A+':pipa-preferencias-v1'),'{"duracao":60}');assert.equal(s.getItem('biblioteca'),'intacta');
});
test('ações de rotina só contam uma vez por dia e respeitam modo e disponibilidade',()=>{
 const s=store();M.ativar(s,A,true);const now=Date.now();
 const ev={tipo:'rotina',acao:'agenda',dia:'2026-12-16'};
 assert.ok(M.gravar(s,A,ev,now));assert.equal(M.gravar(s,A,ev,now),false);
 assert.equal(M.atalho(M.ler(s,A),'gestao'),null);
 M.gravar(s,A,{...ev,dia:'2026-12-17'},now);
 assert.equal(M.atalho(M.ler(s,A),'gestao').comando,'Agenda de hoje');
 assert.equal(M.atalho(M.ler(s,A),'ia'),null);assert.equal(M.atalho(M.ler(s,A),'gestao',{agendaDisponivel:false}),null);
 assert.equal(M.acao('não quero consultar bncc'),'');assert.equal(M.acao('consultar bncc'),'bncc');
});
test('limites e dados corrompidos não bloqueiam a conversa nem são sobrescritos sem ação explícita',()=>{
 const s=store();M.ativar(s,A,true);assert.equal(observar(s,C,999),false);
 const now=Date.now();observar(s,C,45,A,now-91*86400000);assert.equal(M.ler(s,A).eventos.length,0);
 for(let i=0;i<105;i++)observar(s,C,50);assert.equal(M.ler(s,A).eventos.length,96);
 const k=A+':pipa-memoria-v1';s.setItem(k,'não é json');assert.equal(M.ler(s,A).indisponivel,true);assert.equal(observar(s,C),false);assert.throws(()=>M.ativar(s,A,true));assert.equal(s.getItem(k),'não é json');
 M.limpar(s,A);assert.deepEqual(M.ler(s,A),{ativo:false,eventos:[]});
});
test('resumo não mostra turmas excluídas e informa apenas hábitos com evidência suficiente',()=>{
 const s=store();M.ativar(s,A,true);observar(s,C);assert.deepEqual(M.descrever(M.ler(s,A),[]),[]);
 observar(s,C);assert.deepEqual(M.descrever(M.ler(s,A),[]),[]);
 assert.match(M.descrever(M.ler(s,A),[{id:'qa-g',disciplina:C.disciplina,serie:C.serie,letra:'G',turno:'Manhã'}])[0],/G · Manhã · Plano: 50 min/);
});

test('fluxo real de confirmação aprende e preenche apenas os campos não informados',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8'),s=store();
 M.ativar(s,A,true);
 const t={id:'qa-g',serie:C.serie,letra:'G',disciplina:C.disciplina,turno:'Manhã'};
 const respostas=[],els=new Map();
 const el=id=>{if(!els.has(id))els.set(id,{value:'',options:(id==='disciplina'?[C.disciplina]:[C.serie]).map(value=>({value})),dispatchEvent(){},reportValidity(){return true;},requestSubmit(){}});return els.get(id);};
 const ctx=vm.createContext({PipaDialogo:require('../modules/pipa-dialogo.js'),PipaMemoria:M,localStorage:s,baseRascunho:A,
  turmas:[t],turmasErro:false,normal:v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(),
  novoPlanoAssistente:null,perfilDisciplina:C.disciplina,turmaNome:t=>[t.serie,t.letra,t.disciplina,t.turno].join(' · '),
  document:{getElementById:el},Event:class{},dataLocal:()=> '2026-12-18',
  mensagemAssistente:(texto,usuario,acoes)=>respostas.push({texto,acoes}),salvarConversaPipa:()=>{},salvarRascunho:()=>{},novoPlano:()=>true,abrirAvaliacao:()=>true,selecionarTurma:()=>{}});
 vm.runInContext(html.slice(html.indexOf('function memoriaPipa('),html.indexOf('const respostasDaPipa =')),ctx);
 const iniciar=()=>{ctx.novoPlanoAssistente={tema:'',serie:'',anoPendente:null,duracao:null,disciplina:'',aguardando:'tema',modo:'avaliacao'};};
 for(const tema of ['Futsal','Dança']){
  iniciar();ctx.responderNovoPlanoAssistente(tema+' para o 2º G com 60 minutos, 6 objetivas e 2 discursivas, nível fácil, valor 10',false);
  respostas.at(-1).acoes.find(a=>a.rotulo==='Abrir rascunho').executar();
 }
 iniciar();ctx.responderNovoPlanoAssistente('Vôlei para o 2º G, 3 objetivas e 1 discursiva',false);
 assert.match(respostas.at(-1).texto,/costuma usar 60 minutos/);
 ctx.responderNovoPlanoAssistente('60 minutos',false);
 assert.match(respostas.at(-1).texto,/modelo habitual/);
 respostas.at(-1).acoes.find(a=>a.rotulo==='Completar com meu modelo habitual').executar();
 assert.deepEqual(JSON.parse(JSON.stringify(ctx.novoPlanoAssistente.config)),{objetivas:3,discursivas:1,dificuldade:'Fácil',avValor:10});
 assert.ok(!respostas.at(-1).acoes.some(a=>a.rotulo==='Completar com meu modelo habitual'));
});
test('pedidos naturais para guardar preferências só reconhecem campos conhecidos',()=>{
 assert.deepEqual(M.preferencia('prefiro aulas de 60 minutos'),{campo:'duracao',valor:60});
 assert.deepEqual(M.preferencia('lembre que minhas aulas duram 100 minutos'),{campo:'duracao',valor:100});
 assert.deepEqual(M.preferencia('prefiro metodologia pratica orientada'),{campo:'metodologia',valor:'Prática orientada'});
 assert.deepEqual(M.preferencia('prefiro avaliacoes no formato simulado'),{campo:'formato',valor:'Simulado'});
 assert.equal(M.preferencia('nao prefiro aulas de 60 minutos'),null);
 assert.equal(M.preferencia('lembre que minhas aulas duram 400 minutos').valor,null);
 assert.equal(M.preferencia('lembre meu aluno'),null);
});

test('preferências específicas são explícitas, isoladas, validadas e permitem herança parcial',()=>{
 const s=store(),g={duracao:50,metodologia:'Aprendizagem colaborativa',formato:'Prova'};
 const turma={id:C.turmaId,disciplina:C.disciplina,serie:C.serie,alunos:['dado fictício']};
 const outra={...turma,id:'qa-h'};
 M.salvarPreferenciaTurma(s,A,turma,{duracao:70,formato:'Simulado',metodologia:'texto livre',alunos:['segredo']});
 assert.deepEqual(M.combinarPreferencias(g,M.preferenciaTurma(s,A,turma)),{duracao:70,metodologia:g.metodologia,formato:'Simulado',origens:{duracao:'turma',metodologia:'geral',formato:'turma'}});
 for(const [conta,t] of [[A,outra],[B,turma],[V,turma],[A,{...turma,serie:'1º ano - Ensino Médio'}],[A,{...turma,disciplina:'Matemática'}]]){
  assert.deepEqual(M.combinarPreferencias(g,M.preferenciaTurma(s,conta,t)),{...g,origens:{duracao:'geral',metodologia:'geral',formato:'geral'}});
 }
 assert.doesNotMatch(s.getItem(A+':pipa-memoria-v1:preferencias-turmas-v1'),/alunos|segredo|dado fictício|texto livre/);
 M.salvarPreferenciaTurma(s,A,turma,{});assert.equal(M.preferenciaTurma(s,A,turma).duracao,null);
 assert.equal(M.ler(s,A).ativo,false);
});
test('preferências corrompidas não são sobrescritas',()=>{
 const s=store(),t={id:C.turmaId,disciplina:C.disciplina,serie:C.serie},key=A+':pipa-memoria-v1:preferencias-turmas-v1';
 s.setItem(key,'corrompido');assert.equal(M.preferenciaTurma(s,A,t).indisponivel,true);
 assert.throws(()=>M.salvarPreferenciaTurma(s,A,t,{duracao:50}));assert.equal(s.getItem(key),'corrompido');
});
test('recomendação para a semana considera somente planos da própria turma ou não vinculados',()=>{
 const t={id:'qa-g',disciplina:C.disciplina,serie:C.serie},a={turma:t.id,assunto:'Jogos cooperativos'};
 const mk=(id,vinculo,modo='plano',conteudo='Jogos cooperativos')=>({id,dados:{modo,disciplina:t.disciplina,serie:t.serie,turmaVinculo:vinculo,conteudo}});
 const registros=[mk('outra','qa-h'),mk('livre',''),mk('mesma','qa-g'),mk('prova','qa-g','avaliacao')];
 assert.equal(M.recomendarMaterial(a,t,registros).id,'mesma');
 assert.equal(M.recomendarMaterial(a,t,registros.slice(0,2)).id,'livre');
 assert.equal(M.recomendarMaterial(a,t,[registros[0],registros[3]]),null);
 assert.equal(M.recomendarMaterial({...a,turma:'qa-h'},t,registros),null);
});
test('fluxo real sugere duração da turma, aceita correção e abre avaliação com formato específico',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8'),s=store();
 const t={id:C.turmaId,serie:C.serie,letra:'G',disciplina:C.disciplina,turno:'Manhã'};
 s.setItem(A+':pipa-preferencias-v1',JSON.stringify({duracao:50,formato:'Prova'}));
 M.salvarPreferenciaTurma(s,A,t,{duracao:70,formato:'Simulado'});
 const respostas=[],els=new Map();
 const el=id=>{if(!els.has(id))els.set(id,{value:'',options:(id==='disciplina'?[C.disciplina]:[C.serie]).map(value=>({value})),dispatchEvent(){}});return els.get(id);};
 const ctx=vm.createContext({PipaDialogo:require('../modules/pipa-dialogo.js'),PipaMemoria:M,localStorage:s,baseRascunho:A,turmas:[t],turmasErro:false,
  normal:v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(),novoPlanoAssistente:{tema:'',serie:'',anoPendente:null,duracao:null,disciplina:'',aguardando:'tema',modo:'avaliacao'},perfilDisciplina:C.disciplina,turmaNome:t=>t.letra,
  document:{getElementById:el},Event:class{},dataLocal:()=> '2026-12-23',mensagemAssistente:(texto,usuario,acoes)=>respostas.push({texto,acoes}),salvarConversaPipa:()=>{},salvarRascunho:()=>{},novoPlano:()=>true,abrirAvaliacao:()=>true,selecionarTurma:()=>{}});
 vm.runInContext(html.slice(html.indexOf('function memoriaPipa('),html.indexOf('const respostasDaPipa =')),ctx);
 ctx.responderNovoPlanoAssistente('Vôlei para o 2º G',false);
 assert.match(respostas.at(-1).texto,/para esta turma é 70 minutos/);
 ctx.responderNovoPlanoAssistente('55 minutos',false);
 assert.match(respostas.at(-1).texto,/55 minutos.*Formato preferido: Simulado/);
 respostas.at(-1).acoes.find(a=>a.rotulo==='Abrir rascunho').executar();
 assert.equal(el('duracao').value,55);assert.equal(el('formato').value,'Simulado');
});
