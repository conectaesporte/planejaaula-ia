const {test}=require('node:test'),assert=require('node:assert/strict'),W=require('../modules/workspace-data.js');
const store=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}};
const library='planejaaula-teste212-biblioteca-v1',classes='planejaaula-teste212-turmas-v1',agenda='planejaaula-teste212-agenda-v1',profile='planejaaula-teste212-perfil-v1';
test('scopes never fall back to shared legacy records and keep existing account copies',()=>{
 const s=store();s.setItem(library,'[{"id":"legacy"}]');s.setItem('planejaaula-account-v1:a:materials','[{"id":"copied"}]');
 const a=W.create(s,'a'),b=W.create(s,'b'),v=W.create(s);
 assert.deepEqual(a.list(library),[{id:'copied'}]);assert.deepEqual(b.list(library),[]);assert.deepEqual(v.list(library),[]);
 a.set(classes,'[{"id":"a-class"}]');a.set(agenda,'[{"id":"a-lesson"}]');a.set(profile,'Educação Física');
 b.set(classes,'[{"id":"b-class"}]');b.set(profile,'Matemática');
 assert.deepEqual(a.list(classes),[{id:'a-class'}]);assert.deepEqual(b.list(agenda),[]);assert.equal(a.get(profile),'Educação Física');assert.equal(b.get(profile),'Matemática');assert.equal(v.get(profile),null);
 assert.equal(s.getItem(library),'[{"id":"legacy"}]');assert.notEqual(a.db,b.db);assert.notEqual(a.db,v.db);
});
test('legacy merge preserves destination records and detects conflicts without modifying originals',()=>{
 const source=[{id:'x',body:'source'},{id:'y',body:'new'}],dest=[{id:'x',body:'existing'}];
 const plan=W.mergeRows(dest,source);assert.equal(plan.conflicts,1);assert.equal(plan.copied,1);assert.deepEqual(plan.next,[dest[0],source[1]]);assert.equal(source[0].body,'source');
 assert.equal(W.mergeRows(plan.next,[source[1]]).identical,1);
});
test('invalid scoped storage is not overwritten by a fallback',()=>{
 const s=store();s.setItem('planejaaula-account-v1:a:settings','broken');const a=W.create(s,'a');
 assert.throws(()=>a.get(profile));assert.throws(()=>a.set(profile,'EF'));assert.equal(s.getItem('planejaaula-account-v1:a:settings'),'broken');
});

// Draft backup format and restore planner share the same logic used by the UI.
test('backup v1 is compatible and v2 requires all three slots', async()=>{
 const {BACKUP_V1,BACKUP_V2,normalizeDraftSlots,draftSlots}=await import('../modules/backup-drafts.js');
 const normalize=v=>{if(v===null||typeof v==='string')return v;throw Error('invalid');};
 assert.deepEqual(draftSlots('draft:test'),['draft:test','draft:test:2','draft:test:3']);
 assert.deepEqual(normalizeDraftSlots({rascunho:'first'},BACKUP_V1,normalize),['first',null,null]);
 assert.deepEqual(normalizeDraftSlots({rascunhos:['first',null,'third']},BACKUP_V2,normalize),['first',null,'third']);
 assert.throws(()=>normalizeDraftSlots({rascunhos:['first']},BACKUP_V2,normalize));
 assert.throws(()=>normalizeDraftSlots({rascunhos:[null,{},null]},BACKUP_V2,normalize));
});
test('three-draft restore preserves occupied slots and is idempotent',async()=>{
 const {planDraftRestore}=await import('../modules/backup-drafts.js');
 const source=['old1','old2','old3'],target=['current',null,null];
 const plan=planDraftRestore(source,target);
 assert.deepEqual(plan,{writes:[{slot:1,draft:'old2'},{slot:2,draft:'old3'}],identical:0,blocked:1});
 const next=[...target];for(const {slot,draft} of plan.writes)next[slot]=draft;
 assert.deepEqual(next,['current','old2','old3']);
 assert.deepEqual(planDraftRestore(source,next),{writes:[],identical:2,blocked:1});
 assert.deepEqual(target,['current',null,null]);assert.deepEqual(source,['old1','old2','old3']);
 next[0]=null;
 assert.deepEqual(planDraftRestore(source,next),{writes:[{slot:0,draft:'old1'}],identical:2,blocked:0});
});
test('draft restore uses a free alternative slot while retaining matching copies',async()=>{
 const {planDraftRestore}=await import('../modules/backup-drafts.js');
 const source=['same','same',null];
 assert.deepEqual(planDraftRestore(source,['current',null,'same']),{writes:[{slot:1,draft:'same'}],identical:1,blocked:0});
 assert.deepEqual(planDraftRestore(source,['current','same','same']),{writes:[],identical:2,blocked:0});
 assert.deepEqual(planDraftRestore(['a',null,null],['current',null,null]),{writes:[{slot:1,draft:'a'}],identical:0,blocked:0});
});


// Preparação do backup v3: planejador puro, sem tocar no storage.
test('backup da agenda mantém IDs e dependências; restauração repetida é idempotente',async()=>{
 const {planWorkspaceRestore}=await import('../modules/backup-workspace.js');
 const source={turmas:[{id:'t',serie:'2º',letra:'A'}],materials:[{id:'m',dados:{turmaVinculo:'t'},html:'<p>Plano</p>'}],agenda:[{id:'a',data:'2026-12-21',assunto:'Aula',turma:'t',material:'m'}]};
 const destination={turmas:[],materials:[],agenda:[]},original=JSON.stringify(source);
 const plan=planWorkspaceRestore(source,destination);
 assert.equal(plan.turmas.writes[0].id,'t');assert.equal(plan.materials.writes[0].dados.turmaVinculo,'t');
 assert.equal(plan.agenda.writes[0].material,'m');assert.equal(plan.agenda.writes[0].turma,'t');
 const restored=Object.fromEntries(Object.keys(plan).map(k=>[k,plan[k].writes]));
 const repeat=planWorkspaceRestore(source,restored);
 for(const result of Object.values(repeat)){assert.equal(result.writes.length,0);assert.equal(result.identical,1);}
 assert.equal(JSON.stringify(source),original);assert.deepEqual(destination,{turmas:[],materials:[],agenda:[]});
});
test('conflito de turma impede vínculo errado nos materiais e agenda',async()=>{
 const {planWorkspaceRestore}=await import('../modules/backup-workspace.js');
 const source={turmas:[{id:'t',serie:'2º',letra:'A'}],materials:[{id:'m',dados:{turmaVinculo:'t'},html:'plano'}],agenda:[{id:'a',data:'2026-12-21',assunto:'Aula',turma:'t',material:'m'}]};
 for(const existing of [{id:'t',serie:'3º',letra:'B'},{id:'outro',serie:'2º',letra:'A'}]){
  const target={turmas:[existing],materials:[],agenda:[]};const snapshot=JSON.stringify(target);
  const plan=planWorkspaceRestore(source,target);assert.equal(plan.turmas.conflicts,1);
  assert.equal(plan.materials.blocked,1);assert.equal(plan.agenda.blocked,1);
  assert.equal(JSON.stringify(target),snapshot);
 }
});
test('material conflitante ou ausente bloqueia a aula associada, mas não outra aula',async()=>{
 const {planWorkspaceRestore}=await import('../modules/backup-workspace.js');
 const turma={id:'t',serie:'2º',letra:'A'},material={id:'m',dados:{},html:'original'};
 const source={turmas:[turma],materials:[material],agenda:[
  {id:'a',data:'2026-12-21',assunto:'Aula',turma:'t',material:'m'},
  {id:'b',data:'2026-12-21',assunto:'Outra aula',turma:'t'},
  {id:'c',data:'2026-12-21',assunto:'Sem material no pacote',turma:'t',material:'inexistente'}
 ]};
 const target={turmas:[turma],materials:[{...material,html:'outro'}],agenda:[]};
 const plan=planWorkspaceRestore(source,target);
 assert.equal(plan.materials.conflicts,1);assert.equal(plan.agenda.blocked,2);
 assert.deepEqual(plan.agenda.writes.map(a=>a.id),['b']);
});
test('coleções corrompidas e IDs duplicados são rejeitados antes de planejar',async()=>{
 const {planWorkspaceRestore}=await import('../modules/backup-workspace.js');
 const blank={turmas:[],materials:[],agenda:[]};
 assert.throws(()=>planWorkspaceRestore({...blank,agenda:[{id:'a',data:'inválida',turma:'t',assunto:'Aula'}]},blank));
 const turma={id:'t',serie:'2º',letra:'A'};
 assert.throws(()=>planWorkspaceRestore(blank,{...blank,turmas:[turma,turma]}),/duplicado/);
 assert.throws(()=>planWorkspaceRestore({...blank,turmas:null},blank));
});

test('V3 requires exactly three draft slots and management collections; removes unknown fields',async()=>{
 const {BACKUP_V3,normalizeDraftSlots}=await import('../modules/backup-drafts.js');
 const {normalizeWorkspaceRecords}=await import('../modules/backup-workspace.js');
 assert.deepEqual(normalizeDraftSlots({rascunhos:['a',null,'b']},BACKUP_V3,x=>x),['a',null,'b']);
 assert.throws(()=>normalizeDraftSlots({rascunhos:['a']},BACKUP_V3,x=>x));
 const normalized=normalizeWorkspaceRecords({turmas:[{id:'t',serie:'2º',letra:'A',tokenIA:'segredo'}],agenda:[{id:'a',data:'2026-12-21',assunto:'Aula',turma:'t',admin:true}]});
 assert(!('tokenIA' in normalized.turmas[0]));assert(!('admin' in normalized.agenda[0]));
 assert.throws(()=>normalizeWorkspaceRecords({turmas:[],agenda:[{id:'a',data:'2026-02-31',assunto:'Aula',turma:'t'}]}),/Data inválida/);
 assert.throws(()=>normalizeWorkspaceRecords({turmas:[]}),/Coleção inválida/);
});
