(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.RedeProfLetivo=api;})(globalThis,function(){
 'use strict';
 const fields=[['conteudos','Conteúdos e temas'],['bncc','Habilidades curriculares conferidas'],['objetivos','Objetivos de aprendizagem'],['metodos','Metodologias e recursos'],['avaliacao','Avaliação e recuperação']];
 const periods=['1','2','3','4'];
 const validYear=y=>Number.isInteger(y)&&y>=2000&&y<=2100;
 const validText=(s,n)=>typeof s==='string'&&s.length<=n;
 const blank=(year,turma,label)=>({year,turma,label,bimestres:Object.fromEntries(periods.map(n=>[n,Object.fromEntries(fields.map(([k])=>[k,'']))]))});
 const valid=r=>r&&validYear(r.year)&&validText(r.turma,250)&&validText(r.label,500)&&r.bimestres&&periods.every(n=>r.bimestres[n]&&fields.every(([k])=>validText(r.bimestres[n][k],2000)));
 const hasContent=b=>fields.some(([k])=>b[k].trim());
 const id=r=>JSON.stringify([r.year,r.turma]);
 function normalizeRows(rows){
  if(!Array.isArray(rows)||rows.length>300||!rows.every(valid)||new Set(rows.map(id)).size!==rows.length)throw Error('Planejamento inválido ou duplicado.');
  return rows.map(r=>({year:r.year,turma:r.turma,label:r.label,bimestres:Object.fromEntries(periods.map(n=>[n,Object.fromEntries(fields.map(([k])=>[k,r.bimestres[n][k]]))]))}));
 }
 function planRestore(incoming,current,compatible){
  const source=normalizeRows(incoming),target=normalizeRows(current),byId=new Map(target.map(r=>[id(r),r]));
  const result={writes:[],identical:0,conflicts:0,blocked:0,capacity:0};
  for(const row of source){
   if(row.turma&&!compatible.has(row.turma)){result.blocked++;continue;}
   const old=byId.get(id(row));
   if(old){if(JSON.stringify(old)===JSON.stringify(row))result.identical++;else result.conflicts++;continue;}
   if(target.length+result.writes.length>=300){result.capacity++;continue;}
   result.writes.push(row);
  }
  return result;
 }
 function open(storage,scope){
  if(typeof scope!=='string'||!(scope==='visitante'||scope.startsWith('conta:')&&scope.length>6))throw Error('Conta inválida.');
  const key='redeprof-planejamento-letivo-v1:'+encodeURIComponent(scope);
  function read(){const raw=storage.getItem(key),rows=raw===null?[]:JSON.parse(raw);return {raw,rows:normalizeRows(rows)};}
  function save(snapshot,row){
   if(!valid(row))throw Error('Planejamento inválido.');
   const current=read();if(!snapshot||current.raw!==snapshot.raw)throw Error('O planejamento foi alterado em outra janela.');
   const rows=current.rows.filter(r=>id(r)!==id(row));if(periods.some(n=>hasContent(row.bimestres[n])))rows.push(row);
   if(rows.length>300)throw Error('Limite de planejamentos atingido.');
   const raw=JSON.stringify(rows);storage.setItem(key,raw);return {raw,rows};
  }
  function restore(incoming,compatible){
   const current=read(),plan=planRestore(incoming,current.rows,compatible);
   if(plan.writes.length){
    if(storage.getItem(key)!==current.raw)throw Error('O planejamento foi alterado em outra janela.');
    storage.setItem(key,JSON.stringify([...current.rows,...plan.writes]));
   }
   return plan;
  }
  return Object.freeze({read,save,restore});
 }
 function format(row,n='anual'){return ['PLANEJAMENTO '+(n==='anual'?'ANUAL':n+'º BIMESTRE')+' — '+row.year,row.label||'Sem turma vinculada',...(n==='anual'?periods:[n]).flatMap(p=>['',p+'º BIMESTRE',...fields.map(([k,l])=>l+': '+(row.bimestres[p][k].trim()||'A definir'))])].join('\n');}
 return Object.freeze({fields,periods,validYear,blank,hasContent,open,format,normalizeRows,planRestore});
});