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
g.BNCCFiltro=Object.freeze({filtrar});
})(globalThis);
