const {test}=require('node:test');
const assert=require('node:assert/strict');
const q=require('../modules/qualidade-pedagogica.js');
const linhas=[['EF67EF03',222,'Esportes de marca'],['EF67EF04',222,'Práticas esportivas']];
test('somente códigos que pertencem à base filtrada são conferidos',()=>{
 const r=q.referencia('ef67ef03 e EF06MA07',linhas);
 assert.deepEqual(r.validos,['EF67EF03']);assert.deepEqual(r.invalidos,['EF06MA07']);
 assert.deepEqual(r.linhas,[linhas[0]]);
 assert.deepEqual(q.curricular('EF67EF03 e EF67EF04','EF67EF03',linhas),{invalidos:['EF67EF04'],ausentes:[]});
 assert.deepEqual(q.curricular('EF67EF03','',linhas).invalidos,['EF67EF03']);
 assert.deepEqual(q.referencia('EF67EF03',[]).invalidos,['EF67EF03']);
});
test('bloqueia questões ou alternativas idênticas, gabarito duplicado e percentual incoerente',()=>{
 const prova={ok:true,qs:[{texto:'Questão?',alts:['A','A','C','D','E']},{texto:'Questão?',alts:[]}],respostas:['1. A','1. B','2. Conceito 40%, exemplo 40%','3. A']};
 const r=q.avaliarProva(prova,{objetivas:1,discursivas:1});
 for(const texto of ['alternativas vazias ou repetidas','enunciado ausente ou repetido','mais de uma resposta','não somam 100%','fora da avaliação'])assert(r.erros.some(x=>x.includes(texto)),texto);
});
test('não confunde expressões matemáticas, acentos ou símbolos distintos',()=>{
 const p={ok:true,qs:[{texto:'3 + 2',alts:['3 + 2','3 - 2','avó','avô','CO']},{texto:'3 - 2',alts:[]}],respostas:['1. A','2. Identifica operação 40%, resolve 60%']};
 assert.deepEqual(q.avaliarProva(p,{objetivas:1,discursivas:1}).erros,[]);
 p.respostas[1]='2. Explicação';
 assert(q.avaliarProva(p,{objetivas:1,discursivas:1}).avisos.some(x=>x.includes('crédito parcial')));
});
test('apoios específicos, alerta de fonte e anexos sem afirmar precisão',()=>{
 assert.match(q.orientacaoInclusiva('Leitura simplificada e apoio visual'),/comandos curtos/);
 assert.match(q.orientacaoInclusiva('Comunicação multimodal'),/oral, escrita/);
 assert.match(q.orientacaoInclusiva('Alternativas de participação motora'),/ação motora equivalente/);
 assert.match(q.orientacaoInclusiva('Atividades graduadas e apoio individual'),/retirada progressiva/);
 assert.equal(q.avisosGerais('Consulte https://example.invalid e imagem abaixo.',{}).length,2);
});

// Regressoes da Beta 4.9.5
{
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),test=require('node:test');
const dir=__dirname+'/..',html=fs.readFileSync(dir+'/index.html','utf8'),Q=require(dir+'/modules/qualidade-pedagogica.js');require(dir+'/modules/bncc-filtro.js');const F=globalThis.BNCCFiltro,base=JSON.parse(fs.readFileSync(dir+'/bncc-curricular-extraida.json','utf8'));
const rows=F.filtrar(base,'Educação Física','2º ano - Ensino Médio','Jogos cooperativos e inclusão social');
const ref=F.sugerir(rows,'Jogos cooperativos e inclusão social','Educação Física');
const d={disciplina:'Educação Física',serie:'2º ano - Ensino Médio',tipo:'Teórico-prática',duracao:'50'};
const good='### Metodologia\n- [5 min] Abertura: aquecimento\n- [10 min] Demonstração: passes\n- **[27 min] Prática:** estudantes arremessam e passam a bola.\n- [8 min] Fechamento: reflexão.';
test('BNCC recuperação temática EM',()=>assert.deepEqual(ref.map(r=>r[0]),['EM13LGG501','EM13LGG502']));
test('BNCC sem conjurar códigos em recorte Fundamental',()=>assert.ok(F.sugerir(F.filtrar(base,'Educação Física','6º ano - Fundamental'),'Jogos cooperativos e inclusão social','Educação Física').every(r=>r[0].startsWith('EF'))));
test('BNCC não força especialização em Artes',()=>assert.notDeepEqual(F.sugerir(F.filtrar(base,'Artes','2º ano - Ensino Médio'),'Jogos cooperativos e inclusão social','Artes').map(r=>r[0]),['EM13LGG501','EM13LGG502']));
test('BNCC sem linhas não inventa',()=>assert.deepEqual(F.sugerir([],'Jogos cooperativos e inclusão','Educação Física'),[]));
test('referência local expõe códigos e página',()=>{const r=Q.referenciasVisiveis('### Objetivos\nAnalisar regras.',ref);assert.match(r,/EM13LGG501 \(BNCC, p\. 495\)/);assert.match(r,/EM13LGG502/);assert.match(r,/não certifica/);});
test('referências avaliação antes orientação sem cabeçalho extra',()=>{const result=Q.referenciasVisiveis('### Alinhamento curricular\nTema.\n### Orientações ao professor\nSugestões.',ref,true);assert.ok(result.indexOf('EM13LGG501')<result.indexOf('### Orientações'));assert.equal((result.match(/^###/gm)||[]).length,2)});
test('quatro etapas com markdown',()=>assert.deepEqual(Q.revisarPlano(good,d).erros,[]));
test('soma divergente exige correção local',()=>assert.match(Q.revisarPlano(good.replace('[27 min]','[30 min]'),d).erros.join(),/somar 50/));
test('etapa omitida sinaliza revisão',()=>assert.ok(Q.revisarPlano(good.replace(/- \[8 min\].*/,''),d).avisos.length));
test('inclusão não transfere validação',()=>assert.match(Q.revisarPlano(good+'\nO aluno será o responsável por validar a regra.',d).avisos.join(),/responsabilidade/));
test('organização da BNCC no EM',()=>assert.match(Q.revisarPlano(good+'\nUnidade temática "Jogos e Brincadeiras"',d).avisos.join(),/Ensino Médio/));
test('detecção de prática apenas escrita',()=>assert.match(Q.revisarPlano(good.replace('estudantes arremessam e passam a bola.','grupos escrevem cartazes e discutem regras.'),d).avisos.join(),/ação corporal/));
test('prática real sem falso aviso',()=>assert.equal(Q.revisarPlano(good,d).avisos.length,0));
test('prática não se resume a executar cartazes',()=>assert.match(Q.revisarPlano(good.replace('estudantes arremessam e passam a bola.','grupos executam cartazes e discutem a corrida.'),d).avisos.join(),/ação corporal/));
test('prática com ação descrita na linha seguinte',()=>assert.equal(Q.revisarPlano(good.replace('estudantes arremessam e passam a bola.','rodada em pares.\nestudantes passam a bola.'),d).avisos.length,0));
test('aula teórica não exige ação motora',()=>assert.equal(Q.revisarPlano(good.replace('estudantes arremessam e passam a bola.','grupos discutem as regras.'),{...d,tipo:'Teórica'}).avisos.length,0));
test('exportação usa tema como título e viewport mobile',()=>{assert.match(html,/h\.textContent=temaDocumento/);assert.match(html,/d\.title=temaDocumento/);assert.match(html,/initial-scale=1"><title>RedeProf — Documento pedagógico/);assert.match(html,/qualidade-pedagogica\.js\?v=4\.9\.7/);});
test('orientação por componentes',()=>{assert.match(Q.orientacaoDisciplina(d),/vivência corporal/);assert.match(Q.orientacaoDisciplina({disciplina:'Matemática'}),/raciocínio/);assert.match(Q.orientacaoDisciplina({disciplina:'História'}),/fontes/);assert.match(Q.orientacaoDisciplina({disciplina:'Biologia'}),/evidência/)});
test('identidade e versão',()=>{assert.ok(!html.includes('PlanejaAula IA —'));assert.match(html,/RedeProf — Plano de aula|RedeProf — Documento pedagógico/);const release=JSON.parse(fs.readFileSync(dir+'/release.json','utf8'));assert.equal(release.channel,'beta');assert.match(release.version,/^\d+\.\d+\.\d+$/);assert.ok(html.includes('<span class="version">BETA '+release.version+'</span>'));const sw=fs.readFileSync(dir+'/sw.js','utf8');assert.ok(sw.includes("const CACHE=PREFIX+'build-"+release.version+"';"));assert.match(sw,/bncc-filtro\.js\?v=4\.9\.5/);assert.ok(html.includes('./modules/ia-sessao.js?v='+release.version));assert.ok(sw.includes('./modules/ia-sessao.js?v='+release.version));});
test('todos os recursos estáticos referenciados no aplicativo estão no cache offline com a versão exata',()=>{
 const sw=fs.readFileSync(dir+'/sw.js','utf8');
 const lista=sw.match(/const FILES=(\[[^\n]+\]);/);
 assert.ok(lista,'Lista de recursos offline não encontrada');
 const files=new Set(JSON.parse(lista[1].replaceAll("'",'"')));
 const refs=new Set([...html.matchAll(/<(?:script|link|img)\b[^>]*?\b(?:src|href)=["'](\.\/[^"']+)["']/gi)].map(m=>m[1]));
 assert.ok(refs.size>15,'A auditoria deve encontrar as referências locais do aplicativo');
 for(const ref of refs)assert.ok(files.has(ref),'Recurso fora do cache: '+ref);
 for(const ref of files)assert.ok(fs.existsSync(dir+'/'+ref.split('?')[0]),'Recurso do cache inexistente: '+ref);
});
test('scripts inline sintaxe',()=>{for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){if(/src=|type="module"|application\/json/.test(m[1]))continue;new vm.Script(m[2]);}});


}


test('planejamento letivo salva bimestres por ano, turma e conta sem sobrescrever outros registros',()=>{
 const api=require('../modules/planejamento-letivo.js'),map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
 const a=api.open(storage,'conta:prof-a'),b=api.open(storage,'conta:prof-b'),guest=api.open(storage,'visitante');
 let snap=a.read(),r=api.blank(2027,'turma-a','2º A');r.bimestres['1'].conteudos='Jogos cooperativos';r.bimestres['4'].avaliacao='Registro reflexivo';snap=a.save(snap,r);
 let other=api.blank(2027,'turma-b','2º B');other.bimestres['2'].conteudos='Danças';snap=a.save(snap,other);
 let prev=api.blank(2026,'turma-a','2º A');prev.bimestres['1'].conteudos='Atletismo';snap=a.save(snap,prev);
 const reopened=api.open(storage,'conta:prof-a').read();assert.equal(reopened.rows.length,3);assert.equal(reopened.rows.find(x=>x.year===2027&&x.turma==='turma-a').bimestres['4'].avaliacao,'Registro reflexivo');assert.equal(b.read().rows.length,0);assert.equal(guest.read().rows.length,0);assert.match(api.format(r,'anual'),/Jogos cooperativos/);assert.match(api.format(r,'4'),/Registro reflexivo/);
 const stale=reopened;other.bimestres['2'].conteudos='Novas danças';a.save(reopened,other);assert.throws(()=>a.save(stale,r),/outra janela/);assert.equal(a.read().rows.length,3);
});
test('planejamento letivo não substitui registros locais inválidos',()=>{
 const api=require('../modules/planejamento-letivo.js');let raw='malformado';const storage={getItem:()=>raw,setItem:(_,v)=>raw=v};const a=api.open(storage,'conta:x');assert.throws(()=>a.read());assert.throws(()=>a.save({raw,rows:[]},api.blank(2027,'','')));assert.equal(raw,'malformado');
});

test('backup letivo restaura somente planos ausentes e com turma compatível',()=>{
 const api=require('../modules/planejamento-letivo.js'),map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
 const store=api.open(storage,'conta:backup'),make=(year,tid,content)=>{const r=api.blank(year,tid,'Turma');r.bimestres['1'].conteudos=content;return r;};
 const original=make(2027,'a','Preservado');store.save(store.read(),original);
 const incoming=[make(2027,'a','Diferente'),make(2028,'a','Novo'),make(2027,'b','Sem vínculo'),make(2027,'','Sem turma')];
 let plan=store.restore(incoming,new Set(['a']));assert.equal(plan.writes.length,2);assert.equal(plan.conflicts,1);assert.equal(plan.blocked,1);
 assert.equal(store.read().rows.find(r=>r.year===2027&&r.turma==='a').bimestres['1'].conteudos,'Preservado');
 plan=store.restore(incoming,new Set(['a']));assert.equal(plan.writes.length,0);assert.equal(plan.identical,2);assert.equal(store.read().rows.length,3);
 assert.throws(()=>store.restore([incoming[0],incoming[0]],new Set(['a'])),/duplicado/);
 assert.equal(store.read().rows.length,3);assert.deepEqual(api.open(storage,'conta:outro').read().rows,[]);
});
test('backup letivo normaliza apenas campos previstos e preserva conteúdo ao atingir limite',()=>{
 const api=require('../modules/planejamento-letivo.js');
 const current=Array.from({length:300},(_,i)=>api.blank(2027,'a'+i,'Turma'));
 const row=api.blank(2028,'b','Outra');row.tokenIA='secreto';row.bimestres['1'].extra='ignorar';
 const clean=api.normalizeRows([row]);assert.equal(clean[0].tokenIA,undefined);assert.equal(clean[0].bimestres['1'].extra,undefined);
 const plan=api.planRestore(clean,current,new Set(['b']));assert.equal(plan.capacity,1);assert.equal(plan.writes.length,0);
});

test('acompanhamento letivo utiliza datas da escola e registros reais sem confundir turmas',()=>{
 const api=require('../modules/planejamento-letivo.js');let r=api.blank(2027,'t1','2º A');
 const agenda=[{id:'a1',turma:'t1',data:'2027-02-02',estado:'Ministrada',material:'m1'},{id:'a2',turma:'t1',data:'2027-03-03',estado:'Planejada',material:'m2'},{id:'a3',turma:'t1',data:'2027-04-01',estado:'Cancelada',material:'m3'},{id:'a4',turma:'t1',data:'2027-04-03',estado:'Adiada'},{id:'a5',turma:'t2',data:'2027-03-02',estado:'Ministrada'},{id:'a6',turma:'t1',data:'2027-05-01',estado:'Ministrada'},{id:'a7',turma:'t1',data:'2027-03-05',estado:'Outro'}];
 const mats=[{id:'m1',dados:{turmaVinculo:'t1'}},{id:'m2',dados:{}},{id:'m3',dados:{turmaVinculo:'t2'}},{id:'m4',dados:{turmaId:'t1'}}],diary=[{data:'2027-03-05'},{data:'2027-06-01'}];
 assert.equal(api.overview(r,'1',agenda,mats,diary).configured,false);
 r=api.setRange(r,'1','2027-02-01','2027-04-30');const a=api.overview(r,'1',agenda,mats,diary);
 assert.deepEqual([a.done,a.planned,a.postponed,a.cancelled,a.other,a.diary],[1,1,1,1,1,1]);assert.deepEqual(a.materials.map(x=>x.id),['m1','m2']);assert.deepEqual(a.classMaterials.map(x=>x.id),['m1','m4']);assert.equal(api.overview(r,'anual',agenda,mats,diary).done,2);
 assert.throws(()=>api.setRange(r,'2','2027-04-30','2027-06-01'),/sobrepor/);assert.throws(()=>api.setRange(r,'2','2027-02-30','2027-06-01'),/válidos/);assert.throws(()=>api.setRange(r,'2','2026-12-01','2027-06-01'),/válidos/);assert.equal(api.setRange(r,'1','','').bimestres['1'].inicio,'');
 assert.equal(api.planRestore([r],[],new Set(['t1'])).writes[0].bimestres['1'].fim,'2027-04-30');
 const old=api.blank(2027,'t1','2º A');for(const b of Object.values(old.bimestres)){delete b.inicio;delete b.fim;}assert.equal(api.normalizeRows([old])[0].bimestres['1'].inicio,'');
});

test('Pipa prioriza registros explícitos, não infere conteúdo trabalhado e preserva confirmação no backup',()=>{
 const api=require('../modules/planejamento-letivo.js');let r=api.blank(2027,'t1','2º A');
 r.bimestres['1'].conteudos='Jogos cooperativos\nDanças\nDanças';r=api.setRange(r,'1','2027-02-01','2027-04-30');
 const b=r.bimestres['1'];assert.equal(api.progress(b).all.length,2);api.mark(b,'Jogos cooperativos',true);
 const agendas=[{id:'a',turma:'t1',data:'2027-03-01',estado:'Ministrada',assunto:'Danças'},{id:'b',turma:'t1',data:'2027-03-06',estado:'Planejada',assunto:'Futsal',material:'m1'},{id:'c',turma:'t2',data:'2027-03-04',estado:'Planejada',assunto:'Outra turma'}];
 const materials=[{id:'m1',dados:{conteudo:'Futsal',turmaVinculo:'t1'}},{id:'m2',dados:{conteudo:'Danças',turmaVinculo:'t1'}}];
 const s=api.suggest(r,'1','2027-03-03',agendas,materials);assert.equal(s.topic,'Futsal');assert.equal(s.material.id,'m1');assert.equal(s.last.assunto,'Danças');assert.deepEqual(s.progress.pending,['Danças']);assert.equal(api.currentPeriod(r,'2027-03-03'),'1');assert.equal(api.currentPeriod(r,'2027-05-01'),null);
 const local=api.suggest(r,'1','2027-03-07',agendas,materials);assert.equal(local.topic,'Danças');assert.equal(local.material.id,'m2');
 const restored=api.planRestore([r],[],new Set(['t1'])).writes[0];assert.deepEqual(api.progress(restored.bimestres['1']).done,['Jogos cooperativos']);assert.match(api.format(r,'1'),/\[Trabalhado\] Jogos cooperativos/);
 b.conteudos='Jogos com regras diferentes\nDanças';api.reconcile(b);assert.deepEqual(api.progress(b).done,[]);assert.throws(()=>api.mark(b,'Inexistente',true));const bad=JSON.parse(JSON.stringify(r));bad.bimestres['1'].trabalhados=['Inexistente'];assert.throws(()=>api.normalizeRows([bad]),/inválido/);
});

test('Pipa sugere tema apenas no bimestre vigente, sem sobrepor agenda ou acervo de outra turma',()=>{
 const api=require('../modules/planejamento-letivo.js');
 const make=(id)=>{const r=api.blank(2027,id,id);r.bimestres['1'].conteudos='Futsal\nDanças';api.mark(r.bimestres['1'],'Futsal',true);return api.setRange(r,'1','2027-02-01','2027-04-30');};
 const rows=[make('a'),make('b')],classes=['a','b'].map(id=>({id,serie:'2º ano',disciplina:'Educação Física'}));
 const materials=[{id:'wrong',dados:{modo:'plano',turmaVinculo:'b',serie:'2º ano',disciplina:'Educação Física',conteudo:'Danças'}},{id:'right',dados:{modo:'plano',turmaVinculo:'a',serie:'2º ano',disciplina:'Educação Física',conteudo:'Danças'}}];
 const today='2027-03-03',limit='2027-03-09';
 let result=api.proactiveTopics(rows,classes,today,limit,[],materials);
 assert.equal(result.length,2);assert.equal(result[0].tema,'Danças');assert.equal(result[0].material,'right');
 assert.deepEqual(api.proactiveTopics(rows,classes,'2027-05-01','2027-05-07',[],materials),[]);
 const scheduled={turma:'a',estado:'Planejada',data:'2027-03-05',assunto:'Atletismo'};
 assert.deepEqual(api.proactiveTopics(rows,classes,today,limit,[scheduled],materials).map(x=>x.turma),['b']);
 scheduled.data='2027-04-01';scheduled.assunto='Danças';
 assert.deepEqual(api.proactiveTopics(rows,classes,today,limit,[scheduled],materials).map(x=>x.turma),['b']);
 assert.equal(api.proactiveTopics(rows,[classes[0]],today,limit,[],[materials[0]])[0].material,'');
 api.mark(rows[0].bimestres['1'],'Danças',true);
 assert.deepEqual(api.proactiveTopics(rows,[classes[0]],today,limit,[],materials),[]);
});

test('Pipa cruza diário e indicadores sem inferir aprendizagem nem expor observações ou outras turmas',()=>{
 const api=require('../modules/pipa-dialogo.js');
 const t={id:'a',serie:'2º ano',disciplina:'Educação Física',diarioRP:[
   {id:'1',data:'2027-03-10',conteudo:'Jogos cooperativos',obs:'DADO PRIVADO'},
   {id:'2',data:'2027-03-12',conteudo:'Jogos cooperativos'},
   {id:'3',data:'2027-03-11',conteudo:'Dança'},
   {id:'4',data:'2027-01-01',conteudo:'Antigo'},
   {id:'5',data:'2027-03-20',conteudo:'Futuro'}]};
 const indicator=(id,turma,tema,data,atingiram)=>({id,turma,turmaNome:turma,tema,data,atingiram,total:10,criterio:'Executar tarefa'});
 const inds=[indicator('old','a','Jogos cooperativos','2027-03-10',8),indicator('new','a','Jogos cooperativos','2027-03-12',7),indicator('other','b','Dança','2027-03-12',1),indicator('future','a','Dança','2027-03-20',9)];
 const mat=(id,turma)=>({id,dados:{modo:'avaliacao',disciplina:t.disciplina,serie:t.serie,conteudo:'Dança',turmaVinculo:turma}});
 const result=api.acompanhamentoTurma(t,inds,[mat('b','b'),mat('a','a')],'2027-02-15','2027-03-15');
 assert.equal(result.registros,3);assert.equal(result.temas,2);
 assert.deepEqual(result.itens.map(x=>[x.tema,x.indicador?.id,x.material]),[['Jogos cooperativos','new',''],['Dança',undefined,'a']]);
 assert.ok(!JSON.stringify(result).includes('DADO PRIVADO'));
 assert.equal(api.acompanhamentoTurma(t,null,null,'2027-02-15','2027-03-15').indicatorOk,false);
 assert.equal(api.acompanhamentoTurma({...t,diarioRP:[{id:'x',data:'2027-02-30',conteudo:'Invalido'}]},inds,[],'2027-02-15','2027-03-15').diaryOk,false);
 assert.equal(api.acaoTurma('Pipa, como está a aprendizagem desta turma?'),'aprendizagem');
 assert.equal(api.acaoTurma('não acompanhe aprendizagem desta turma'),null);
});
