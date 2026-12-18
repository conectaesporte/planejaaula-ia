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
