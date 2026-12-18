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
