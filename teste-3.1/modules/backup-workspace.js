// Planejamento puro do backup do acervo principal. Nenhuma gravação, remapeamento ou exclusão.
// A integração deve replanejar com o estado atual imediatamente antes de gravar.
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
const text=v=>typeof v==='string';
const id=v=>text(v)&&!!v.trim()&&v.length<=512;
const fields={turmas:['serie','letra','disciplina','turno','qtd','escola'],
 agenda:['data','hora','turma','turmaNome','material','assunto','estado','notas']};
const canonical=v=>Array.isArray(v)?v.map(canonical):object(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
function normalize(row,kind){
 if(!object(row)||!id(row.id))throw Error('Registro inválido: '+kind);
 if(kind==='materials'){
  if(!object(row.dados)||!text(row.html))throw Error('Material inválido');
  if(row.dados.turmaVinculo!=null&&!text(row.dados.turmaVinculo))throw Error('Vínculo de material inválido');
  return row; // Normalize and sanitize using the existing backup material codec before calling.
 }
 const required=kind==='turmas'?['serie','letra']:['data','assunto','turma'];
 if(required.some(k=>!text(row[k])||!row[k].trim()))throw Error('Campo obrigatório inválido: '+kind);
 if(fields[kind].some(k=>row[k]!=null&&!text(row[k])))throw Error('Campo inválido: '+kind);
 if(kind==='agenda'&&(!/^\d{4}-\d{2}-\d{2}$/.test(row.data)||!Number.isFinite(Date.parse(row.data+'T00:00:00Z'))||new Date(row.data+'T00:00:00Z').toISOString().slice(0,10)!==row.data))throw Error('Data inválida da agenda');
 return {id:row.id,...Object.fromEntries(fields[kind].map(k=>[k,row[k]??'']))};
}
function collection(rows,kind){
 if(!Array.isArray(rows))throw Error('Coleção inválida: '+kind);
 const map=new Map();
 for(const row of rows){const value=normalize(row,kind);if(map.has(value.id))throw Error('Identificador duplicado: '+kind);map.set(value.id,value);}
 return map;
}
export function normalizeWorkspaceRecords(dados){
 if(!object(dados))throw Error('Gestão inválida no backup.');
 return Object.fromEntries(['turmas','agenda'].map(k=>[k,[...collection(dados[k],k).values()]]));
}
const keyTurma=t=>['serie','letra','disciplina','turno','escola'].map(k=>t[k].normalize('NFKC').trim().toLowerCase()).join('|');
function group(source,target,kind,eligible=()=>true,extraConflict=()=>false){
 const writes=[],compatible=new Set(),counts={identical:0,conflicts:0,blocked:0};
 for(const [key,row] of source){
  const existing=target.get(key);
  if(!eligible(row)){counts.blocked++;continue;}
  if(existing){
   if(equal(existing,row)){counts.identical++;compatible.add(key);}
   else counts.conflicts++;
  }else if(extraConflict(row,writes)){counts.conflicts++;}
  else{writes.push(row);compatible.add(key);}
 }
 return {writes,compatible,counts};
}
export function planWorkspaceRestore(source,target){
 // Validate all three collections before returning any proposed writes.
 const maps=Object.fromEntries(['turmas','materials','agenda'].map(kind=>[kind,[collection(source[kind],kind),collection(target[kind],kind)]]));
 const [st,dt]=maps.turmas,[sm,dm]=maps.materials,[sa,da]=maps.agenda;
 const turmas=group(st,dt,'turmas',()=>true,(row,writes)=>[...dt.values(),...writes].some(t=>keyTurma(t)===keyTurma(row)));
 const materials=group(sm,dm,'materials',row=>!row.dados.turmaVinculo||turmas.compatible.has(row.dados.turmaVinculo));
 const agenda=group(sa,da,'agenda',row=>turmas.compatible.has(row.turma)&&(!row.material||materials.compatible.has(row.material)));
 return Object.fromEntries(Object.entries({turmas,materials,agenda}).map(([kind,plan])=>[kind,{writes:plan.writes,compatibleIds:[...plan.compatible],...plan.counts}]));
}
