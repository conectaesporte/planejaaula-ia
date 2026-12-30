(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.RedeProfLetivo=api;})(globalThis,function(){
 'use strict';
 const fields=[['conteudos','Conteúdos e temas'],['bncc','Habilidades curriculares conferidas'],['objetivos','Objetivos de aprendizagem'],['metodos','Metodologias e recursos'],['avaliacao','Avaliação e recuperação']];
 const periods=['1','2','3','4'];
 const validYear=y=>Number.isInteger(y)&&y>=2000&&y<=2100;
 const validText=(s,n)=>typeof s==='string'&&s.length<=n;
 const isoDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
 const dates=b=>({inicio:b.inicio===undefined?'':b.inicio,fim:b.fim===undefined?'':b.fim});
 const validRange=(b,y)=>{const {inicio,fim}=dates(b);return (inicio===''&&fim==='')||(isoDate(inicio)&&isoDate(fim)&&inicio<=fim&&inicio.startsWith(y+'-')&&fim.startsWith(y+'-'));};
 const rangesValid=r=>{
  const ranges=periods.map(n=>dates(r.bimestres[n])).filter(x=>x.inicio);
  return ranges.every((x,i)=>ranges.slice(i+1).every(y=>x.fim<y.inicio||y.fim<x.inicio));
 };
 const topics=b=>[...new Set(b.conteudos.split(/\r?\n/).map(x=>x.trim()).filter(Boolean))];
 const worked=b=>b.trabalhados===undefined?[]:b.trabalhados;
 const validWorked=b=>Array.isArray(worked(b))&&worked(b).length<=50&&worked(b).every(t=>typeof t==='string'&&topics(b).includes(t))&&new Set(worked(b)).size===worked(b).length;
 function reconcile(b){b.trabalhados=worked(b).filter(t=>topics(b).includes(t));return b;}
 function progress(b){const all=topics(b),done=worked(b);return {all,done,pending:all.filter(t=>!done.includes(t)),manageable:all.length<=50};}
 function mark(b,topic,done){
  const p=progress(b);if(!p.manageable||!p.all.includes(topic))throw Error('Revise os conteúdos do bimestre.');
  b.trabalhados=p.all.filter(t=>t===topic?done:p.done.includes(t));return b;
 }
 function currentPeriod(row,today){if(!isoDate(today)||!valid(row))return null;return periods.find(n=>{const r=dates(row.bimestres[n]);return r.inicio&&today>=r.inicio&&today<=r.fim;})||null;}
 function suggest(row,n,today,agenda=[],materials=[]){
  const p=progress(row.bimestres[n]),info=overview(row,n,agenda,materials);
  const next=info.configured&&isoDate(today)?info.lessons.find(x=>x.estado==='Planejada'&&x.data>=today):null;
  const last=info.configured&&isoDate(today)?info.lessons.filter(x=>x.estado==='Ministrada'&&x.data<=today).at(-1):null;
  const topic=next?.assunto||(p.manageable?p.pending[0]:null)||'';
  const norm=s=>String(s||'').normalize('NFKC').trim().toLocaleLowerCase('pt-BR');
  const material=next?.material?info.materials.find(m=>String(m.id)===String(next.material)&&(!m.dados?.turmaVinculo&&!m.dados?.turmaId||info.classMaterials.some(x=>x.id===m.id))):topic?info.classMaterials.find(m=>norm(m.dados.conteudo)===norm(topic)):null;
  return {next:next||null,last:last||null,topic,material:material||null,progress:p};
 }
 // Suggestions never certify that an unconfirmed theme has not been taught.
 function proactiveTopics(rows,classes,today,limit,agenda,materials){
  if(!isoDate(today)||!isoDate(limit)||limit<today||!Array.isArray(rows)||!Array.isArray(classes)||!Array.isArray(agenda)||!Array.isArray(materials))return [];
  const norm=s=>String(s||'').normalize('NFKC').trim().toLocaleLowerCase('pt-BR');
  const byId=new Map(classes.filter(t=>t?.id&&t.serie&&t.disciplina).map(t=>[t.id,t]));
  const results=[];
  for(const row of rows){
   if(!valid(row)||!byId.has(row.turma)||row.year!==Number(today.slice(0,4)))continue;
   const t=byId.get(row.turma),period=currentPeriod(row,today);
   if(!period)continue;
   const b=row.bimestres[period],p=progress(b),topic=p.manageable?p.pending[0]:'';
   if(!topic||topic.length>150)continue;
   // A planned class takes precedence, and an already scheduled topic should not be duplicated.
   if(agenda.some(a=>a?.turma===t.id&&a.estado==='Planejada'&&isoDate(a.data)&&a.data>=today&&(a.data<=limit||norm(a.assunto)===norm(topic))))continue;
   const material=materials.filter(x=>x?.id&&x.dados?.modo==='plano'&&x.dados.turmaVinculo===t.id&&x.dados.serie===t.serie&&norm(x.dados.disciplina)===norm(t.disciplina)&&norm(x.dados.conteudo)===norm(topic))
     .sort((a,b)=>String(b.atualizado||'').localeCompare(String(a.atualizado||''))||String(a.id).localeCompare(String(b.id)))[0];
   results.push({tipo:'temaLetivo',id:row.year+'-'+period+'-'+t.id,turma:t.id,tema:topic,data:today,ano:row.year,periodo:period,fim:b.fim,material:material?.id||'',disciplina:t.disciplina,serie:t.serie});
  }
  return results.sort((a,b)=>a.fim.localeCompare(b.fim)||a.turma.localeCompare(b.turma));
 }
 const blank=(year,turma,label)=>({year,turma,label,bimestres:Object.fromEntries(periods.map(n=>[n,{...Object.fromEntries(fields.map(([k])=>[k,''])),inicio:'',fim:'',trabalhados:[]}]))});
 const valid=r=>r&&validYear(r.year)&&validText(r.turma,250)&&validText(r.label,500)&&r.bimestres&&periods.every(n=>r.bimestres[n]&&fields.every(([k])=>validText(r.bimestres[n][k],2000))&&validRange(r.bimestres[n],r.year)&&validWorked(r.bimestres[n]))&&rangesValid(r);
 const hasPedagogy=b=>fields.some(([k])=>b[k].trim());
 const hasContent=b=>hasPedagogy(b)||!!dates(b).inicio;
 function setRange(row,n,inicio,fim){
  if(!periods.includes(n)||!valid(row))throw Error('Planejamento inválido.');
  const next=normalizeRows([row])[0];Object.assign(next.bimestres[n],{inicio,fim});
  if(!validRange(next.bimestres[n],row.year))throw Error('Informe início e fim válidos no ano letivo, ou deixe ambos vazios.');
  if(!rangesValid(next))throw Error('As datas não podem se sobrepor a outro bimestre.');
  return next;
 }
 function overview(row,n,agenda=[],materials=[],diary=[]){
  const range=n==='anual'?{inicio:row.year+'-01-01',fim:row.year+'-12-31'}:dates(row.bimestres[n]);
  const configured=!!row.turma&&!!range.inicio&&!!range.fim;
  const within=x=>configured&&isoDate(x)&&x>=range.inicio&&x<=range.fim;
  const matching=configured?agenda.filter(x=>x&&x.turma===row.turma&&within(x.data)):[];
  const counted=matching.filter(x=>['Planejada','Ministrada','Adiada','Cancelada'].includes(x.estado));
  const lessons=counted.filter(x=>x.estado!=='Cancelada').sort((a,b)=>(a.data+String(a.hora||'')).localeCompare(b.data+String(b.hora||'')));
  const ids=new Set(lessons.filter(x=>x.material).map(x=>String(x.material)));
  const classMaterials=row.turma?materials.filter(x=>x&&x.dados&&(x.dados.turmaVinculo===row.turma||(!x.dados.turmaVinculo&&x.dados.turmaId===row.turma))):[];
  return {configured,range,planned:lessons.filter(x=>x.estado==='Planejada').length,done:lessons.filter(x=>x.estado==='Ministrada').length,postponed:lessons.filter(x=>x.estado==='Adiada').length,cancelled:counted.filter(x=>x.estado==='Cancelada').length,other:matching.length-counted.length,diary:configured&&Array.isArray(diary)?diary.filter(x=>x&&within(x.data)).length:0,lessons,materials:materials.filter(x=>x&&ids.has(String(x.id))),classMaterials};
 }
 const id=r=>JSON.stringify([r.year,r.turma]);
 function normalizeRows(rows){
  if(!Array.isArray(rows)||rows.length>300||!rows.every(valid)||new Set(rows.map(id)).size!==rows.length)throw Error('Planejamento inválido ou duplicado.');
  return rows.map(r=>({year:r.year,turma:r.turma,label:r.label,bimestres:Object.fromEntries(periods.map(n=>[n,{...Object.fromEntries(fields.map(([k])=>[k,r.bimestres[n][k]])),...dates(r.bimestres[n]),trabalhados:topics(r.bimestres[n]).filter(t=>worked(r.bimestres[n]).includes(t))}]))}));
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
 function format(row,n='anual'){return ['PLANEJAMENTO '+(n==='anual'?'ANUAL':n+'º BIMESTRE')+' — '+row.year,row.label||'Sem turma vinculada',...(n==='anual'?periods:[n]).flatMap(p=>['',p+'º BIMESTRE',...(dates(row.bimestres[p]).inicio?['Período: '+dates(row.bimestres[p]).inicio+' a '+dates(row.bimestres[p]).fim]:[]),...fields.map(([k,l])=>l+': '+(row.bimestres[p][k].trim()||'A definir')),...(topics(row.bimestres[p]).length?['Acompanhamento (confirmação do professor):',...topics(row.bimestres[p]).map(t=>(worked(row.bimestres[p]).includes(t)?'[Trabalhado] ':'[Sem confirmação] ')+t)]:[])])].join('\n');}
 return Object.freeze({fields,periods,validYear,blank,hasContent,hasPedagogy,open,format,normalizeRows,planRestore,setRange,overview,topics,reconcile,progress,mark,currentPeriod,suggest,proactiveTopics});
});