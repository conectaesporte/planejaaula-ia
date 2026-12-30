const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const PipaDialogo=require('../modules/pipa-dialogo.js');
const html=fs.readFileSync(__dirname+'/../index.html','utf8');
const source=html.slice(html.indexOf('function responderNovoPlanoAssistente('),html.indexOf('const respostasDaPipa ='));
const options=id=>[...html.match(new RegExp('<select id="'+id+'"[^>]*>([\\s\\S]*?)</select>'))[1].matchAll(/<option(?:\s[^>]*)?>([^<]+)<\/option>/g)].map(m=>({value:m[1]==='Selecione'?'':m[1]}));
const disciplinas=options('disciplina');
const serie=options('serie');
function setup(perfilDisciplina=''){
 const mensagens=[];
 const ctx={PipaDialogo,novoPlanoAssistente:null,turmas:[],perfilDisciplina,
  normal:s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(),
  document:{getElementById:id=>({options:id==='disciplina'?disciplinas:serie})},
  mensagemAssistente:(texto,usuario,acoes)=>mensagens.push({texto,acoes}),
  preferenciasContextoPipa:()=>({origens:{}}),habitosPipa:()=>({})};
 vm.createContext(ctx);vm.runInContext(source,ctx);
 return {ctx,mensagens,enviar:(texto,novo=false)=>ctx.responderNovoPlanoAssistente(texto,novo),ultimo:()=>mensagens.at(-1)};
}
function verificar(s,tema,disciplina,serie,duracao){
 const d=s.ctx.novoPlanoAssistente;
 assert.equal(d.tema,tema);assert.equal(d.disciplina,disciplina);assert.equal(d.serie,serie);assert.equal(d.duracao,duracao);
 assert.equal(d.aguardando,'');assert.equal(typeof d.confirmar,'function');
 assert.ok(s.ultimo().acoes.some(x=>x.rotulo==='Abrir rascunho'));
}
test('pedido em duas mensagens: todos os campos identificados sem repetir disciplina',()=>{
 const s=setup();s.enviar('Quero criar um plano de aula',true);assert.match(s.ultimo().texto,/conteúdo/);
 s.enviar('Jogos cooperativos, Educação Física, 2º ano do Ensino Médio, 50 minutos');
 verificar(s,'Jogos cooperativos','Educação Física','2º ano - Ensino Médio',50);assert.equal(s.mensagens.length,2);
});
test('pedido completo em uma mensagem com disciplina explicitada em frase',()=>{
 const s=setup('Matemática');s.enviar('Crie um plano de aula de Educação Física sobre Vôlei para o 1º ano do Ensino Médio com 50 minutos',true);
 verificar(s,'Vôlei','Educação Física','1º ano - Ensino Médio',50);assert.equal(s.ctx.novoPlanoAssistente.disciplinaPerfil,false);
});
test('avaliação completa: disciplina, tema, questões, dificuldade e valor',()=>{
 const s=setup();s.ctx.novoPlanoAssistente={tema:'',serie:'',anoPendente:null,duracao:null,disciplina:'',aguardando:'tema',modo:'avaliacao'};
 s.enviar('Matemática sobre Frações, 6º ano do Fundamental, 40 minutos, 5 objetivas, 2 discursivas, dificuldade média, valor 10');
 verificar(s,'Frações','Matemática','6º ano - Fundamental',40);
 assert.equal(s.ctx.novoPlanoAssistente.config.objetivas,5);assert.equal(s.ctx.novoPlanoAssistente.config.discursivas,2);
 assert.equal(s.ctx.novoPlanoAssistente.config.avValor,10);
});
test('completa dados faltantes fora da ordem das perguntas',()=>{
 const s=setup();s.enviar('Crie um plano de aula sobre Corrida para o 2º ano do Ensino Médio',true);
 assert.match(s.ultimo().texto,/componente curricular/);s.enviar('50 minutos');assert.equal(s.ctx.novoPlanoAssistente.duracao,50);
 s.enviar('EF');verificar(s,'Corrida','Educação Física','2º ano - Ensino Médio',50);
});
test('disciplina ambígua pede escolha sem apagar o restante do pedido',()=>{
 const s=setup('Artes');s.enviar('Crie um plano de aula sobre Movimento, Matemática, Física, 2º ano do Ensino Médio, 50 minutos',true);
 assert.match(s.ultimo().texto,/mais de um componente/);assert.equal(s.ctx.novoPlanoAssistente.tema,'Movimento');
 s.enviar('Física');verificar(s,'Movimento','Física','2º ano - Ensino Médio',50);
});
test('mantém palavras de disciplina quando fazem parte do tema, sem falsa inferência',()=>{
 const s=setup();s.enviar('Crie um plano de aula sobre História do esporte, 2º ano do Ensino Médio, 50 minutos',true);
 assert.equal(s.ctx.novoPlanoAssistente.tema,'História do esporte');assert.equal(s.ctx.novoPlanoAssistente.disciplina,'');
 s.enviar('Educação Física');verificar(s,'História do esporte','Educação Física','2º ano - Ensino Médio',50);
});
test('corrige somente componente informado e mantém tema, série e duração',()=>{
 const s=setup();s.enviar('Crie um plano de aula sobre Danças, Educação Física, 2º ano do Ensino Médio, 50 minutos',true);
 verificar(s,'Danças','Educação Física','2º ano - Ensino Médio',50);
 s.enviar('disciplina: Artes');verificar(s,'Danças','Artes','2º ano - Ensino Médio',50);
});
test('componente desconhecido não é substituído silenciosamente pelo perfil',()=>{
 const s=setup('Matemática');s.enviar('Crie um plano de aula sobre Corpo e movimento, disciplina: desconhecida, 2º ano do Ensino Médio, 50 minutos',true);
 assert.match(s.ultimo().texto,/nome do componente/);s.enviar('EF');verificar(s,'Corpo e movimento','Educação Física','2º ano - Ensino Médio',50);
});
