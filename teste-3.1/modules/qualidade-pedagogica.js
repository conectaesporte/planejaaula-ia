// Verificações locais: não consultam a IA nem certificam a correção factual do material.
(function(g){
 'use strict';
 const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 // Preserve símbolos, acentos e maiúsculas: podem mudar o sentido em Matemática, Línguas e Ciências.
 const chave=x=>String(x??'').normalize('NFC').replace(/\s+/g,' ').trim();
 const codigos=x=>[...new Set((String(x??'').toUpperCase().match(/\b(?:EI\d{2}[A-Z]{2}\d{2}|EF\d{2}[A-Z]{2}\d{2}|EM\d{2}[A-Z]{2,3}\d{2,3})\b/g)||[]))];
 function referencia(texto,linhas){
  const permitidos=new Map((Array.isArray(linhas)?linhas:[]).filter(x=>Array.isArray(x)&&typeof x[0]==='string'&&typeof x[2]==='string').map(x=>[x[0],x]));
  const encontrados=codigos(texto),invalidos=encontrados.filter(c=>!permitidos.has(c));
  return {invalidos,validos:encontrados.filter(c=>permitidos.has(c)),linhas:encontrados.filter(c=>permitidos.has(c)).map(c=>permitidos.get(c))};
 }
 function curricular(texto,referenciaTexto,linhas){
  const r=referencia(referenciaTexto,linhas),citados=codigos(texto);
  return {invalidos:citados.filter(c=>!r.validos.includes(c)),ausentes:r.validos.filter(c=>!citados.includes(c))};
 }
 function avaliarProva(prova,dados){
  if(!prova?.ok)return {erros:['Estrutura da avaliação: '+(prova?.erro||'não reconhecida')+'.'],avisos:[]};
  const erros=[],avisos=[],vistos=new Set();
  const n=Number(dados.objetivas),m=Number(dados.discursivas);
  for(const [i,q] of prova.qs.entries()){
   const k=chave(q.texto);
   if(!k||vistos.has(k))erros.push('Questão '+(i+1)+': enunciado ausente ou repetido.');
   vistos.add(k);
   const alts=q.alts.map(chave);
   if(alts.some(x=>!x)||new Set(alts).size!==alts.length)erros.push('Questão '+(i+1)+': alternativas vazias ou repetidas.');
   if(/\b(?:todas as anteriores|nenhuma das anteriores|acima|abaixo)\b/.test(norm(q.alts.join(' '))))avisos.push('Questão '+(i+1)+': confira alternativas que dependem da posição.');
  }
  const numeros=new Map();
  for(const linha of prova.respostas){
   const match=linha.match(/^(\d+)\.\s+(.+)$/);
   if(!match){erros.push('Gabarito: linha sem número de questão.');continue;}
   const id=Number(match[1]),resposta=match[2].trim();
   if(id<1||id>n+m){erros.push('Gabarito: número '+id+' fora da avaliação.');continue;}
   if(numeros.has(id)){erros.push('Gabarito: mais de uma resposta para a questão '+id+'.');continue;}
   numeros.set(id,resposta);
   if(id<=n&&!/^[A-E]$/.test(resposta))erros.push('Gabarito: indique apenas A–E na questão '+id+'.');
   if(id>n){
    if(/^[A-E]$/i.test(resposta))erros.push('Questão '+id+': falta critério discursivo, não apenas uma letra.');
    const percentuais=[...resposta.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map(x=>Number(x[1].replace(',','.')));
    if(percentuais.length>=2&&Math.abs(percentuais.reduce((a,b)=>a+b,0)-100)>0.01)erros.push('Questão '+id+': os percentuais do critério não somam 100%.');
    else if(percentuais.length<2)avisos.push('Questão '+id+': detalhe critérios observáveis e crédito parcial.');
   }
  }
  return {erros:[...new Set(erros)],avisos:[...new Set(avisos)]};
 }
 function orientacaoInclusiva(apoio){
  const t=norm(apoio);
  if(t.includes('leitura')||t.includes('visual'))return 'Use comandos curtos, exemplo guiado e apoio visual descrito no texto; evite depender de imagens ausentes.';
  if(t.includes('multimodal'))return 'Ofereça resposta oral, escrita, gestual ou por escolha, sem mudar o critério de aprendizagem.';
  if(t.includes('motora'))return 'Ajuste distância, ritmo, posição e objetos; proponha ação motora equivalente escolhida pelo participante.';
  if(t.includes('graduadas')||t.includes('individual'))return 'Gradue complexidade e apoios em etapas, com retirada progressiva e evidência do mesmo objetivo.';
  return 'Vincule uma alternativa acessível ao objetivo e à evidência de aprendizagem, sem presumir necessidades.';
 }
 function orientacaoDisciplina(dados){
  const d=norm(dados?.disciplina),tipo=norm(dados?.tipo);
  if(d==='educacao fisica')return tipo.includes('pratica')?'Inclua vivência corporal real e segura: estudantes executam e ajustam ações em rodadas, com alternativa motora acessível e reflexão. Não substitua a prática por cartazes ou observação.':'Em aula teórica, use análise de situações corporais e exemplos concretos; vivência breve e segura apenas se compatível com recursos e objetivo.';
  if(d==='matematica')return 'Use problema resolvido, justificativa do raciocínio, verificação de resultados e erro conceitual plausível.';
  if(/ciencias|biologia|fisica|quimica/.test(d))return 'Relacione hipótese, observação e evidência; quando houver experimento, descreva procedimento seguro, sem inventar resultados.';
  if(/historia|geografia|filosofia|sociologia/.test(d))return 'Proponha análise de fontes, perspectivas e argumentos; diferencie fatos de interpretações.';
  if(/lingua portuguesa|ingles|artes/.test(d))return 'Inclua leitura, interpretação ou produção autoral coerente com o componente e dê critérios específicos de revisão.';
  return 'Escolha estratégias próprias do componente e da etapa, com evidências observáveis.';
 }
 function revisarPlano(texto,dados){
  const avisos=[],erros=[],raw=String(texto??''),t=norm(raw);
  const blocos=raw.replace(/\*\*|__/g,'').split(/^\s*#{1,6}\s+/m).slice(1).map(b=>{const [titulo,...linhas]=b.trim().split(/\r?\n/);return {titulo:norm(titulo),corpo:linhas.join('\n').trim()};});
  const metodologia=blocos.find(b=>/^(metodologia|desenvolvimento)\b/.test(b.titulo));
  if(!metodologia?.corpo)avisos.push('Inclua a seção Metodologia com as etapas da aula.');
  else {
   const tempos=[...metodologia.corpo.matchAll(/^\s*(?:[-*]\s*)?\[(\d+)\s*min\]/gim)].map(m=>Number(m[1]));
   if(tempos.length!==4||tempos.some(n=>n<=0))avisos.push('Confira as quatro etapas com tempos positivos no formato [n min].');
   else if(tempos.reduce((a,b)=>a+b,0)!==Number(dados.duracao))erros.push('Os minutos da metodologia precisam somar '+dados.duracao+' min.');
   if(norm(dados.disciplina)==='educacao fisica'&&norm(dados.tipo).includes('pratica')){
    const pratica=norm(metodologia.corpo).split(/^\s*(?:[-*]\s*)?\[\d+\s*min\]/m).find(b=>/^\s*pratica\b/.test(b))||'';
    const acao=pratica.split(/[.!?;\n]/).some(frase=>!/\b(?:nao|sem)\s+(?:executar|realizar|praticar|jogar|correr|saltar|movimentar)\b/.test(frase)&&/\b(?:arremess(?:am|em|ar)|lanc(?:am|em|ar)|desloc(?:am|em|ar)|moviment(?:am|em|ar)|salt(?:am|em|ar)|corr(?:em|am|er)|danc(?:am|em|ar)|jog(?:am|uem|ar)|pass(?:am|em|ar) a bola|chut(?:am|em|ar)|equilibr(?:am|em|ar)|dribl(?:am|em|ar)|(?:execut|vivenci|experiment|pratic|realiz)\w*\s+(?:(?:os|as|um|uma|o|a)\s+)?(?:movimentos?|gestos?|jogos?|circuitos?|passes|saltos|corridas|dancas|exercicios|acoes motoras))\b/.test(frase));
    if(!acao)avisos.push('Confira se a etapa prática inclui ação corporal real dos estudantes, e não apenas discussão ou produção escrita.');
   }
  }
  if(/(?:alun[oa]|colega|estudante).{0,110}(?:responsavel por validar|apenas (?:marcar|observar|supervisionar|segurar)|somente (?:marcar|observar|segurar))/.test(t))avisos.push('Revise a inclusão: a responsabilidade pelas adaptações é compartilhada; não atribua papel passivo ou de validação a um estudante por sua condição.');
  if(/ensino medio/.test(norm(dados.serie))&&/unidade tematica\s+["“']?jogos e brincadeiras/.test(t))avisos.push('No Ensino Médio, relacione as práticas corporais às competências e habilidades de Linguagens; não confunda com a estrutura do Ensino Fundamental.');
  return {erros,avisos};
 }
 function referenciasVisiveis(texto,linhas,avaliacao=false){
  if(!linhas?.length)return texto;
  const bloco=linhas.map(x=>'- '+x[0]+' (BNCC, p. '+x[1]+'): '+x[2]).join('\n')+'\nConfira a pertinência dessas habilidades às atividades e à avaliação; a indicação não certifica o alinhamento do material.';
  if(avaliacao)return texto.replace(/^###\s+Orientações ao professor\s*$/im,m=>'\nReferências locais para conferência:\n'+bloco+'\n\n'+m);
  return texto+'\n\n### Habilidades da BNCC — referências locais para conferência\n'+bloco;
 }
 function avisosGerais(texto,dados){
  const c=norm(texto),avisos=[];
  if(/\b(?:doi\s*:|https?:\/\/|www\.)/.test(c))avisos.push('Links e referências não foram verificados. Confira a fonte antes de utilizar.');
  if(/\b(?:anexo|imagem|grafico|tabela)\s+(?:abaixo|a seguir|em anexo)\b/.test(c))avisos.push('Confira se todos os anexos, imagens, gráficos ou tabelas citados estão realmente disponíveis.');
  if(dados?.iaInclusao&&!/adapt|acessib|apoio|alternativ|participa/.test(c))avisos.push('Confira se o apoio inclusivo escolhido foi contemplado de forma concreta.');
  return avisos;
 }
 const api=Object.freeze({referencia,curricular,avaliarProva,orientacaoInclusiva,orientacaoDisciplina,revisarPlano,referenciasVisiveis,avisosGerais});
 if(typeof module==='object'&&module.exports)module.exports=api;else g.QualidadePedagogica=api;
})(globalThis);
