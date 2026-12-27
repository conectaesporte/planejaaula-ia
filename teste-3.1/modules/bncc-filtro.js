// Filtro curricular compartilhado; não atribui habilidades de área a uma disciplina exclusiva.
(function(g){
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const ef={'educacao fisica':'EF','lingua portuguesa':'LP','matematica':'MA','historia':'HI','geografia':'GE','ciencias':'CI','artes':'AR','ingles':'LI','ensino religioso':'ER'};
const em={'educacao fisica':['LGG'],'lingua portuguesa':['LGG','LP'],'matematica':['MAT'],'historia':['CHS'],'geografia':['CHS'],'filosofia':['CHS'],'sociologia':['CHS'],'ciencias':['CNT'],'biologia':['CNT'],'fisica':['CNT'],'quimica':['CNT'],'artes':['LGG'],'ingles':['LGG']};
function filtrar(base,disciplina,serie,tema=''){
const d=norm(disciplina),s=norm(serie),n=parseInt(s),terms=[...new Set(norm(tema).split(/\W+/).filter(t=>t.length>3))];
const rows=base.filter(x=>{if(!Array.isArray(x)||typeof x[0]!=='string'||typeof x[2]!=='string')return false;const c=x[0];if(s.includes('educacao infantil')){const faixa=s.includes('bebes')?'01':s.includes('bem pequenas')?'02':s.includes('criancas pequenas')?'03':'';return faixa?c.startsWith('EI'+faixa):false;}if(s.includes('fundamental')){const m=c.match(/^EF(\d)(\d)([A-Z]{2})\d{2}$/);return !!m&&m[3]===ef[d]&&n>=Number(m[1]==='0'?m[2]:m[1])&&n<=Number(m[2]);}if(s.includes('ensino medio'))return (em[d]||[]).some(k=>c.startsWith('EM13'+k));return false;});
return [...new Map(rows.map(x=>[x[0],x])).values()].map(x=>({x,score:terms.reduce((a,t)=>a+(norm(x[2]).includes(t)?1:0),0)})).sort((a,b)=>b.score-a.score||a.x[0].localeCompare(b.x[0])).map(o=>o.x);
}

const palavras=s=>norm(s).replace(/oes\b/g,'ao').split(/[^a-z]+/).filter(t=>t.length>=4).map(t=>t.replace(/s$/,''));
const ignorar=new Set(palavras('aulas atividades ensino estudo fundamentos introdução exercício exemplos processo grupos trabalho equipe estudantes alunos participantes minutos objetivo aprendizagem professor prática turma materiais espaço escola recurso avaliação conteúdo desenvolvimento observação sobre para esta este esse essa como pelo pela suas seus entre cada mais diferentes formas seus usando meio partir durante apresentar fazer realizar explicar conhecer compreender identificar comparar analisar relacionar utilizar construir experimentar resolver problemas situações aplicar discutir coletiva coletivo regras'));
function sugerir(rows,tema,disciplina=''){
 const topico=norm(tema).split(/[.;\n]/)[0];
 // Relações temáticas conservadoras: apenas códigos já presentes no recorte
 // de componente/etapa; não inventa nem altera a redação oficial.
 const coop=/\b(?:cooper\w*|colabora\w*|inclus\w*|acessibil\w*|exclus\w*|preconceit\w*|respeito as diferencas)\b/.test(topico);
 const corporal=/\b(?:jogos?|brincadeiras?|esportes?|praticas? corporais|movimentos?|dancas?|lutas?|ginastica|atividade fisica)\b/.test(topico);
 if(norm(disciplina)==='educacao fisica'&&coop&&corporal){
   const em=['EM13LGG501','EM13LGG502'].map(c=>rows.find(r=>r[0]===c&&norm(r[2]).includes('praticas corporais'))).filter(Boolean);
   if(em.length)return em;
 }
 if(/\b(revezamentos?|atletismo|corridas? de (velocidade|resistencia|fundo))\b/.test(topico)){
   const esporte=['EF67EF03','EF67EF04'].map(c=>rows.find(r=>r[0]===c&&norm(r[2]).includes('esportes de marca'))).filter(Boolean);
   if(esporte.length)return esporte;
 }
 // Exigir correspondência temática, nunca preencher pela ordem dos códigos.
 const termos=[...new Set(palavras(topico).filter(t=>!ignorar.has(t)))];
 const candidatos=rows.map(row=>({row,tokens:new Set(palavras(row[2]))}));
 const raros=termos.filter(t=>candidatos.filter(c=>c.tokens.has(t)).length<=Math.max(2,rows.length/5));
 const melhores=candidatos.map(({row,tokens})=>{
   const hits=termos.filter(t=>tokens.has(t));
   const forte=hits.some(t=>t.length>=6&&raros.includes(t));
   return {row,pontos:hits.length>=2||forte?hits.length:0};
 }).filter(c=>c.pontos).sort((a,b)=>b.pontos-a.pontos).filter((c,i,lista)=>c.pontos===lista[0].pontos);
 return melhores.length<=2?melhores.map(c=>c.row):[];
}
function codigos(texto){
 return [...new Set((String(texto||'').toUpperCase().match(/\b(?:EI\d{2}[A-Z]{2}\d{2}|EF\d{2}[A-Z]{2}\d{2}|EM\d{2}[A-Z]{2,3}\d{2,3})\b/g)||[]))];
}
g.BNCCFiltro=Object.freeze({filtrar,sugerir,codigos});
})(globalThis);
