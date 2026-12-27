const { test }=require('node:test');
const assert=require('node:assert/strict');
const pipa=require('../modules/pipa-dialogo.js');
test('entende linguagem cotidiana mantendo os dados do professor',()=>{
 for(const [frase,esperado] of [
  ['Pipa, oq tenho hj?','O que tenho hoje?'],
  ['quais são minhas aulas amanhã?','Agenda de amanhã'],
  ['o que tenho que fazer hoje?','Minha rotina de hoje'],
  ['Pipa, me ajude a organizar meu dia','Minha rotina de hoje'],
  ['organiza minha semana','Organizar minha semana'],
  ['cadê meus materiais?','Encontrar material'],
  ['me mostre o material de Vôlei','Buscar material de Vôlei'],
  ['Pipa, quero planejar uma aula de Futsal para o 2º ano do Ensino Médio com 50 minutos','Crie um plano de aula sobre Futsal para o 2º ano do Ensino Médio com 50 minutos'],
  ['monta uma prova de Atletismo','Crie uma prova de Atletismo']
 ])assert.equal(pipa.interpretar(frase),esperado,frase);
});
test('continuidade por contexto sem transformar toda frase em pedido',()=>{
 assert.equal(pipa.interpretar('E amanhã?',{topico:'agenda'}),'Agenda de amanhã');
 assert.equal(pipa.interpretar('E sobre natação?',{topico:'material'}),'Buscar material de natação?');
 assert.equal(pipa.interpretar('E sobre natação?',{topico:'agenda'}),null);
 assert.equal(pipa.interpretar('obrigado'),null);
 assert.equal(pipa.interpretar('2º ano do Ensino Médio'),null);
});
test('negacoes, exclusoes e pedidos compostos nao sao reescritos como ações',()=>{
 for(const frase of ['Não quero criar um plano','Não agende aula amanhã','Apagar tudo','Minha rotina hoje e comparar notas','Nunca crie material'])assert.equal(pipa.interpretar(frase),null,frase);
});
test('atalhos nao duplicam acoes ou interrompem dados pendentes',()=>{
 assert.deepEqual(pipa.sugestoes({temAcoes:true,topico:'agenda'}),[]);
 assert.deepEqual(pipa.sugestoes({emPedido:true,modo:'ia'}),[]);
 assert.equal(pipa.sugestoes({topico:'agenda',periodo:'amanha'})[0].comando,'Agenda de hoje');
 assert.equal(pipa.sugestoes({topico:'material'})[0].comando,'Encontrar material');
 assert.equal(pipa.sugestoes({modo:'ia'})[0].comando,'Crie um plano de aula');
});

test('agendamento reconhece informações dadas sem inventar campos',()=>{
 assert.deepEqual(pipa.agendamento('Pipa, agende uma aula de Futsal amanhã às 8h'),{assunto:'Futsal',dia:'amanha',hora:'08:00'});
 assert.deepEqual(pipa.agendamento('Agendar aula'),{assunto:'',dia:'',hora:undefined});
 assert.deepEqual(pipa.agendamento('Marque uma aula de Dança hoje às 14:30'),{assunto:'Dança',dia:'hoje',hora:'14:30'});
 assert.equal(pipa.agendamento('Não agende uma aula'),null);
});
test('roteamento real da página responde intenção única e pede escolha apenas quando ambígua',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
 const start=html.indexOf('function classificarIntencaoRP(');
 const end=html.indexOf('</script>',start);
 const recebidos=[],respostas=[];
 const ctx=vm.createContext({
   normal:s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(),
   responderGestaoRP:s=>{recebidos.push(s);return true;},
   mensagemAssistente:(texto,usuario,acoes)=>respostas.push({texto,acoes}),
   enviarMensagemAssistente:()=>{}
 });
 vm.runInContext(html.slice(start,end),ctx);
 assert.equal(ctx.interpretarIntencaoRP('minha rotina de hoje'),true);
 assert.deepEqual(recebidos,['minha rotina de hoje']);
 assert.equal(respostas.length,0);
 assert.equal(ctx.interpretarIntencaoRP('minha rotina hoje e comparar notas'),true);
 assert.equal(respostas.length,1);
 assert.equal(respostas[0].acoes.length,2);
 assert.equal(ctx.interpretarIntencaoRP('nao quero comparar notas'),false);
});

const TURMAS_TESTE=[
 {id:'medio-g',serie:'2º ano - Ensino Médio',letra:'G',disciplina:'Educação Física',turno:'Manhã'},
 {id:'fund-g',serie:'2º ano - Fundamental',letra:'G',disciplina:'Matemática',turno:'Tarde'}
];
test('separa tarefas complexas sem quebrar conteúdo com conjunções',()=>{
 assert.deepEqual(pipa.pedidosCompostos('Consulte minha agenda de amanhã e encontre material de vôlei'),[
  {rotulo:'Consultar agenda',comando:'Consulte minha agenda de amanhã'},
  {rotulo:'Buscar material',comando:'encontre material de vôlei'}]);
 assert.deepEqual(pipa.pedidosCompostos('Crie um plano e uma avaliação sobre Futsal').map(x=>x.comando),['Crie um plano de aula sobre Futsal','Crie uma avaliação sobre Futsal']);
 assert.equal(pipa.pedidosCompostos('Crie um plano de dança e expressão corporal').length,0);
 assert.equal(pipa.pedidosCompostos('Não crie um plano e encontre material').length,0);
});
test('turmas abreviadas preservam contexto e não presumem etapa ou turno',()=>{
 const r=pipa.referenciaTurma('Futsal para o 2º G com 50 minutos',TURMAS_TESTE);
 assert.deepEqual(r.ids,['medio-g','fund-g']);assert.equal(r.restante,'Futsal com 50 minutos');
 assert.deepEqual(pipa.referenciaTurma('2G',TURMAS_TESTE,{avulsa:true}).ids,['medio-g','fund-g']);
 assert.deepEqual(pipa.referenciaTurma('turma 2º ano G da manhã',TURMAS_TESTE).ids,['medio-g']);
 assert.deepEqual(pipa.referenciaTurma('para o 2º G do Fundamental',TURMAS_TESTE).ids,['fund-g']);
 assert.deepEqual(pipa.referenciaTurma('turma 3º C',TURMAS_TESTE).ids,[]);
 assert.equal(pipa.referenciaTurma('para o 2º ano do Ensino Médio',TURMAS_TESTE),null);
 assert.equal(pipa.referenciaTurma('para 2 a 3 semanas',TURMAS_TESTE),null);
});
test('personalização prioriza aulas reais, rascunhos e disciplina, exclui canceladas e materiais vinculados',()=>{
 const aulas=[{id:'cancelada',data:'2026-12-18',estado:'Cancelada',assunto:'Não sugerir'},
 {id:'vinculada',data:'2026-12-18',estado:'Planejada',assunto:'Já tem material',material:'m'},
 {id:'aula',data:'2026-12-19',estado:'Planejada',assunto:'Futsal',turma:'medio-g'},
 {id:'distante',data:'2027-01-01',estado:'Planejada',assunto:'Fora do período'}];
 const dados={modo:'gestao',disciplina:'Educação Física',turmas:TURMAS_TESTE,aulas,materiais:[{id:'m'}],hoje:'2026-12-18',limite:'2026-12-24',rascunhos:2};
 const s=pipa.personalizar(dados);
 assert.equal(s[0].comando,'Minha rotina de hoje');
 assert.equal(s[1].id,'aula');assert.match(s[1].rotulo,/Futsal/);
 assert.equal(s[2].tipo,'rascunhos');
 assert.equal(pipa.personalizar({...dados,agendaDisponivel:false,rascunhos:0})[1].comando,'Buscar material de Educação Física');
 assert.ok(!pipa.personalizar({...dados,bibliotecaDisponivel:false,rascunhos:0}).some(x=>x.tipo==='aula'));
 assert.equal(pipa.personalizar({modo:'ia',turmas:[TURMAS_TESTE[0]]})[1].tipo,'turma');
 assert.equal(pipa.personalizar({modo:'gestao'})[0].rotulo,'Minha rotina de hoje');
});
test('planejador real preserva tema, duração e quantidades enquanto resolve uma turma ambígua',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
 const respostas=[];
 const ctx=vm.createContext({PipaDialogo:pipa,turmas:TURMAS_TESTE,turmasErro:false,
  normal:s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(),
  novoPlanoAssistente:null,perfilDisciplina:'',turmaNome:t=>[t.serie,t.letra,t.disciplina,t.turno].join(' · '),
  document:{getElementById:k=>({options:(k==='disciplina'?['Educação Física','Matemática']:['2º ano - Ensino Médio','2º ano - Fundamental']).map(value=>({value}))})},
  mensagemAssistente:(texto,usuario,acoes)=>respostas.push({texto,acoes}),salvarConversaPipa:()=>{},erroBiblioteca:false,habitosPipa:()=>({}),preferenciasContextoPipa:()=>({}),biblioteca:[]});
 vm.runInContext(html.slice(html.indexOf('function vincularTurmaPedidoPipa('),html.indexOf('const respostasDaPipa =')),ctx);
 ctx.responderNovoPlanoAssistente('Crie um plano de aula sobre Futsal para o 2º G com 50 minutos',true);
 assert.match(respostas.at(-1).texto,/mais de uma turma/);
 assert.equal(ctx.novoPlanoAssistente.tema,'Futsal');assert.equal(ctx.novoPlanoAssistente.duracao,50);assert.equal(ctx.novoPlanoAssistente.turmaId,'');
 respostas.at(-1).acoes[0].executar();
 assert.equal(ctx.novoPlanoAssistente.turmaId,'medio-g');assert.equal(ctx.novoPlanoAssistente.disciplina,'Educação Física');
 assert.match(respostas.at(-1).texto,/50 minutos/);assert.equal(typeof ctx.novoPlanoAssistente.confirmar,'function');
 ctx.novoPlanoAssistente={tema:'',serie:'',anoPendente:null,duracao:null,disciplina:'',aguardando:'tema',modo:'avaliacao'};
 ctx.responderNovoPlanoAssistente('de Atletismo para o 2º G da manhã com 50 minutos, 5 objetivas e 2 discursivas, nível fácil, valor 10',false);
 assert.equal(ctx.novoPlanoAssistente.tema,'Atletismo');assert.equal(ctx.novoPlanoAssistente.turmaId,'medio-g');
 assert.equal(ctx.novoPlanoAssistente.config.objetivas,5);assert.equal(ctx.novoPlanoAssistente.config.discursivas,2);
 assert.equal(ctx.novoPlanoAssistente.config.dificuldade,'Fácil');assert.equal(ctx.novoPlanoAssistente.config.avValor,10);
});

test('conversa cotidiana e retomada de materiais sem criar ou consumir IA',()=>{
 assert.equal(pipa.interpretar('Pipa, tenho algum plano sobre Vôlei?'),'Buscar material de Vôlei?');
 assert.equal(pipa.interpretar('e os planos de Natação?',{topico:'material'}),'Buscar material de Natação?');
 assert.equal(pipa.interpretar('e os planos de Natação?',{topico:'agenda'}),null);
 assert.equal(pipa.interpretar('me ajuda a preparar a semana'),'Organizar minha semana');
 assert.equal(pipa.interpretar('quais turmas tenho?'),'Minhas turmas');
 assert.equal(pipa.interpretar('Não tenho algum plano sobre Vôlei?'),null);
});
test('roteiro corporal explicita aquecimento, recursos e participação dentro do tempo',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
 const ctx=vm.createContext({normal:s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()});
 vm.runInContext(html.slice(html.indexOf('function praticaCorporal('),html.indexOf('let uxPasso=')),ctx);
 const d={disciplina:'Educação Física',tipo:'Teórico-prática',conteudo:'Jogos cooperativos',duracao:50,detalhe:'Detalhado'};
 for(const curto of [true,false]){
  const prompt=ctx.roteiroAplicavel(d,curto);
  assert.match(prompt,/aquecimento progressivo/);
  assert.match(prompt,/quantidades ajustáveis/i);
  assert.match(prompt,/ação motora acessível/);
  assert.match(prompt,/\[5 min\].*\[10 min\].*\[27 min\].*\[8 min\]/);
 }
 const parcial='### Preparação\nLimites, rodízio, piso e sinal de parada.\n### Metodologia\n[5 min] Abertura\n[10 min] Demonstração\n[27 min] Prática\n[8 min] Fechamento\n### Tarefa proposta\nPasse a bola.\n### Correção e avaliação\nObserve os passes.\n### Acessibilidade\nDiretor de fluxo.';
 const avisos=ctx.avaliarRoteiro(parcial,d);
 assert.ok(avisos.some(x=>x.includes('aquecimento')));
 assert.ok(avisos.some(x=>x.includes('papéis sugeridos')));
 assert.ok(!ctx.avaliarRoteiro(parcial.replace('Abertura','Abertura com aquecimento').replace('Diretor de fluxo.','Passes adaptados em rodízio.'),d).some(x=>/aquecimento|papéis sugeridos/.test(x)));
 assert.doesNotMatch(ctx.roteiroAplicavel({...d,disciplina:'Matemática'},true),/aquecimento progressivo/);
});
test('reuso de plano por aula conserva vínculo de turma e prioriza material da própria turma',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
 const ctx=vm.createContext({normal:s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()});
 vm.runInContext(html.slice(html.indexOf('function materiaisParaAulaPipa('),html.indexOf('function vincularMaterialPipa(')),ctx);
 const t={id:'g',disciplina:'Educação Física',serie:'2º ano - Ensino Médio'};
 const mk=(id,turmaVinculo)=>({id,dados:{modo:'plano',conteudo:'Jogos cooperativos',disciplina:t.disciplina,serie:t.serie,turmaVinculo}});
 const result=ctx.materiaisParaAulaPipa({assunto:'Jogos cooperativos'},t,[mk('livre',''),mk('outra','h'),mk('propria','g')]);
 assert.deepEqual(Array.from(result,x=>x.id),['propria','livre']);
});

test('Pipa identifica apoios explícitos e preserva o tema original',()=>{
 assert.deepEqual(pipa.pedidoInclusao('Pipa, crie uma atividade adaptada sobre Vôlei para o nível alfabético'),{tipo:'novo',modo:'avaliacao',tema:'Vôlei',apoio:'alfabetico'});
 assert.deepEqual(pipa.pedidoInclusao('Crie um plano de aula adaptado para grafismo sobre Atletismo'),{tipo:'novo',modo:'plano',tema:'Atletismo',apoio:'grafismo'});
 assert.deepEqual(pipa.pedidoInclusao('Adapte minha prova de Capoeira para hipótese silábica'),{tipo:'existente',busca:'Capoeira',apoio:'silabico'});
 assert.equal(pipa.pedidoInclusao('Não crie uma prova adaptada sobre Vôlei'),null);
 assert.equal(pipa.pedidoInclusao('Crie uma prova sobre Vôlei'),null);
});
test('apoios inclusivos combináveis, sem diagnósticos ou truncamento',()=>{
 const apoios=pipa.apoiosInclusao();
 assert.equal(apoios.length,6);
 for(const a of apoios){assert.ok(pipa.orientacaoInclusao([a.id]));}
 assert.equal(pipa.orientacaoInclusao(['desconhecido']),null);
 assert.equal(pipa.orientacaoInclusao([]),null);
 const todos=pipa.orientacaoInclusao(apoios.map(a=>a.id));
 assert.ok(todos&&todos.orientacao.length<=500);
 assert.match(todos.orientacao,/participação ativa e segura/);
 assert.match(todos.orientacao,/sem alegar gerá-las/);
 assert.deepEqual(pipa.orientacaoInclusao(['grafismo','grafismo']),pipa.orientacaoInclusao(['grafismo']));
});

test('análise coletiva compara somente registros anteriores de mesma turma, tema e critério',()=>{
 const r=(id,turma,tema,criterio,total,atingiram,data='2026-12-21')=>({id,turma,turmaNome:turma,tema,criterio,total,atingiram,data});
 const registros=[r('1','g','Vôlei','Explica regras',30,15),r('2','h','Vôlei','Explica regras',30,29),r('3','g','Vôlei','Identifica posições',30,25),r('4','g','Vôlei','Explica regras',20,14,'2026-12-22')];
 const a=pipa.analisarIndicador(registros,'4');
 assert.equal(a.pendentes,6);assert.equal(a.percentual,70);assert.equal(a.comparacao.diferenca,20);
 assert.equal(a.comparacao.total,30);assert.equal(a.finalidade,'Recomposição de aprendizagens');
 assert.match(a.orientacao,/sondagem/);assert.match(a.orientacao,/mesmo critério/);
 assert.equal(pipa.analisarIndicador(registros,'3').comparacao,null);
 assert.equal(pipa.analisarIndicador(registros,'2').comparacao,null);
 assert.equal(pipa.analisarIndicador([r('5','g','Vôlei','Regra',3,3)],'5').finalidade,'Consolidação e aplicação');
});
test('indicadores rejeitam dados inválidos e identificadores duplicados antes da análise',()=>{
 const r={id:'id',turma:'g',turmaNome:'2º G',tema:'Vôlei',criterio:'Explica regras',total:20,atingiram:10,data:'2026-12-21'};
 assert.equal(pipa.validarIndicadores([]),true);
 for(const bad of [null,{},[null],[{...r,total:0}],[{...r,atingiram:21}],[r,r],[{...r,data:'x'}],[{...r,criterio:''}]]){
  assert.equal(pipa.validarIndicadores(bad),false);assert.equal(pipa.analisarIndicador(bad,'id'),null);
 }
 assert.equal(pipa.analisarIndicador([r],'inexistente'),null);
});

test('sugestões proativas relacionam agenda e biblioteca sem cruzar turmas ou substituir vínculo',()=>{
 const g={id:'g',serie:'2º ano',disciplina:'Educação Física'},h={...g,id:'h'};
 const aula=(id,turma,assunto,data='2026-12-23',estado='Planejada',material='')=>({id,turma,assunto,data,estado,material});
 const m=(id,turmaVinculo)=>({id,dados:{modo:'plano',conteudo:'Vôlei',serie:g.serie,disciplina:g.disciplina,turmaVinculo}});
 const base={turmas:[g,h],hoje:'2026-12-23',limite:'2026-12-29',desde:'2026-11-23',
  aulas:[aula('x','g','Vôlei'),aula('y','h','Atletismo','2026-12-24'),aula('z','g','Vôlei','2026-12-25','Planejada','ausente'),aula('v','g','Vôlei','2026-12-22'),aula('c','g','Vôlei','2026-12-23','Cancelada'),aula('l','g','Vôlei','2026-12-26','Planejada','livre')],
  materiais:[m('outra','h'),m('livre',''),m('propria','g')]};
 const a=pipa.proximasAcoes(base);
 assert.deepEqual(a.map(x=>[x.id,x.tipo,x.material]),[['x','reutilizar','propria'],['y','preparar',''],['z','vinculo','']]);
 assert.equal(pipa.proximasAcoes({...base,materiais:[m('outra','h')],aulas:[base.aulas[0]]})[0].tipo,'preparar');
 assert.deepEqual(pipa.proximasAcoes({...base,bibliotecaDisponivel:false}),[]);
 assert.deepEqual(pipa.proximasAcoes({...base,turmasDisponiveis:false}),[]);
});
test('recuperação usa último indicador por contexto, ignora superados, antigos e turmas excluídas',()=>{
 const turma=id=>({id,serie:'2º ano',disciplina:'Educação Física'});
 const r=(id,turma,tema,criterio,atingiram,data='2026-12-22')=>({id,turma,turmaNome:turma,tema,criterio,total:20,atingiram,data});
 const indicadores=[r('antigo','g','Vôlei','Regras',10,'2026-11-10'),r('antes','g','Vôlei','Regras',10,'2026-12-20'),r('depois','g','Vôlei','Regras',20),
 r('recuperar','g','Atletismo','Provas',15),r('velho','h','Dança','Ritmo',2,'2026-11-01'),r('excluida','x','Vôlei','Regras',0),r('futuro','g','Atletismo','Provas',20,'2027-01-01')];
 const base={turmas:[turma('g'),turma('h')],indicadores,hoje:'2026-12-23',limite:'2026-12-29',desde:'2026-11-23'};
 assert.deepEqual(pipa.proximasAcoes(base).map(x=>x.id),['recuperar']);
 assert.deepEqual(pipa.proximasAcoes({...base,agendaDisponivel:false,bibliotecaDisponivel:false}).map(x=>x.id),['recuperar']);
 assert.deepEqual(pipa.proximasAcoes({...base,indicadores:[...indicadores,indicadores[0]]}),[]);
});

test('contexto de turma só interpreta pedidos explícitos e continuidades seguras',()=>{
 assert.equal(pipa.acaoTurma('Agenda desta turma hoje'),'hoje');
 assert.equal(pipa.acaoTurma('E amanhã?','agenda'),'amanha');
 assert.equal(pipa.acaoTurma('E os materiais?','agenda'),'materiais');
 assert.equal(pipa.acaoTurma('Preparar próxima aula desta turma'),'proxima');
 assert.equal(pipa.acaoTurma('E amanhã?','materiais'),null);
 assert.equal(pipa.acaoTurma('E os materiais?'),null);
 for(const frase of ['Não consulte a agenda da turma','Agenda da turma e criar prova','Planejar para outra turma','Apagar materiais desta turma'])assert.equal(pipa.acaoTurma(frase,'agenda'),null);
});
test('materiais contextuais excluem vínculos alheios, séries distintas e turma textual não confirmada',()=>{
 const t={id:'A',disciplina:'Educação Física',serie:'2º ano - Ensino Médio'};
 const m=(id,extras={})=>({id,dados:{conteudo:id,disciplina:t.disciplina,serie:t.serie,...extras}});
 const itens=[m('livre'),m('vinculado',{turmaVinculo:'A'}),m('outra',{turmaVinculo:'B'}),m('manual',{turmaIdentificacao:'2º B'}),m('outra serie',{serie:'3º ano - Ensino Médio'}),m('outra disciplina',{disciplina:'Matemática'})];
 assert.deepEqual(pipa.materiaisTurma(t,itens).map(x=>[x.id,x.vinculado]),[['vinculado',true],['livre',false]]);
 assert.deepEqual(pipa.materiaisTurma(null,itens),[]);
});
