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
