import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pilotSelf,pilotAdmin,pilotState,reportInput,PILOT_MS,RETENTION_MS,purgePilot} from './pilot.mjs';
class Storage{
 constructor(){this.map=new Map();this.tail=Promise.resolve()}
 async get(k){return structuredClone(this.map.get(k))}
 async put(k,v){this.map.set(k,structuredClone(v))}
 async delete(k){return this.map.delete(k)}
 async list({prefix,limit}){return new Map([...this.map].filter(([k])=>k.startsWith(prefix)).sort(([a],[b])=>a.localeCompare(b)).slice(0,limit??Infinity).map(([k,v])=>[k,structuredClone(v)]))}
 transaction(fn){const result=this.tail.then(()=>fn(this));this.tail=result.catch(()=>{});return result}
}
const now=Date.UTC(2026,11,26);
const context={owner:'owner',sid:'valid',origin:'https://test'};
const hooks={active:(s,i)=>s?.id===i.sid&&s.owner===i.owner&&s.origin===i.origin,audit:async(tx,owner,action,target)=>tx.put('test-audit',{owner,action,target})};
async function setup(){
 const db=new Storage();
 await db.put('session',{id:context.sid,owner:context.owner,origin:context.origin});
 for(let i=0;i<12;i++)await db.put('u:t'+i,{uid:'t'+i,email:'t'+i+'@example.invalid',state:i?'approved':'pending',version:1});
 return db;
}
const admin=(db,action,extra={},time=now)=>pilotAdmin(db,{...context,action,...extra},hooks,time);
const self=(db,action,extra={},time=now)=>pilotSelf(db,{uid:'t0',email:'t0@example.invalid',action,...extra},time);
const report={type:'Experiência geral',rating:4,message:'Gostei da agenda de testes.'};
test('feedback consent, fields and privacy checks',()=>{
 const valid={...report,consent:true};
 assert.deepEqual(reportInput(valid,()=>false),report);
 for(const update of [{consent:false},{type:'outro'},{rating:9},{rating:'4'},{message:'curto'},{message:'a'.repeat(1201)},{message:null}])assert.equal(reportInput({...valid,...update},()=>false),null);
 assert.equal(reportInput(valid,()=>true),null);
 assert.equal(reportInput({...valid,rating:null},()=>false).rating,null);
});
test('admin gate and optimistic concurrency',async()=>{
 const db=await setup();
 assert.equal((await admin(db,'beta-enroll',{uid:'t0',version:1,sid:'wrong'})).error,'LOCKED');
 assert.equal((await admin(db,'beta-list',{owner:'another'})).error,'LOCKED');
 assert.equal((await admin(db,'beta-enroll',{uid:'t0',version:2})).error,'CONFLICT');
 assert.equal((await admin(db,'beta-enroll',{uid:'unknown',version:1})).error,'CONFLICT');
 assert.equal((await admin(db,'beta-enroll',{uid:'t0',version:1})).ok,true);
 assert.equal((await admin(db,'beta-enroll',{uid:'t0',version:1})).error,'CONFLICT');
 assert.equal((await db.get('u:t0')).state,'pending');
 assert.equal((await db.get('u:t0')).version,1);
});
test('ten participant cap serializes concurrent enrollment',async()=>{
 const db=await setup();
 const results=await Promise.all(Array.from({length:12},(_,i)=>admin(db,'beta-enroll',{uid:'t'+i,version:1})));
 assert.equal(results.filter(x=>x.ok).length,10);
 assert.equal(results.filter(x=>x.error==='PILOT_FULL').length,2);
 assert.equal((await admin(db,'beta-list')).rows.length,10);
});
test('feedback rejects uninvited or mismatched identities; admin receives only voluntary feedback',async()=>{
 const db=await setup();
 assert.equal((await self(db,'beta-report',{report})).error,'NOT_PARTICIPANT');
 assert.equal((await self(db,'beta-me')).state,'none');
 await admin(db,'beta-enroll',{uid:'t0',version:1});
 assert.equal((await self(db,'beta-report',{email:'other@example.invalid',report})).error,'NOT_PARTICIPANT');
 assert.equal((await self(db,'beta-me')).state,'active');
 assert.equal((await self(db,'beta-report',{report})).ok,true);
 assert.equal((await self(db,'beta-report',{report})).ok,true);
 assert.equal((await self(db,'beta-report',{report:{...report,rating:5}})).error,'DAILY_REPORT');
 assert.equal((await self(db,'beta-report',{report},now+86400000)).ok,true);
 const {rows}=await admin(db,'beta-list');
 assert.equal(rows[0].reports.length,2);
 assert.equal(rows[0].aiState,'pending');
 assert.deepEqual(rows[0].reports[0].message,report.message);
});
test('end and expiry do not change AI permission',async()=>{
 const db=await setup();
 await admin(db,'beta-enroll',{uid:'t0',version:1});
 assert.equal((await self(db,'beta-me',{},now+PILOT_MS)).state,'expired');
 assert.equal((await self(db,'beta-report',{report},now+PILOT_MS)).error,'NOT_PARTICIPANT');
 assert.equal((await admin(db,'beta-end',{uid:'t0',version:2})).error,'CONFLICT');
 assert.equal((await admin(db,'beta-end',{uid:'t0',version:1})).ok,true);
 assert.equal((await self(db,'beta-report',{report})).error,'NOT_PARTICIPANT');
 assert.equal((await db.get('u:t0')).state,'pending');
 assert.equal(pilotState({until:now},now),'expired');
});

test('self deletion is isolated, repeatable and does not reset daily limit',async()=>{
 const db=await setup();
 await admin(db,'beta-enroll',{uid:'t0',version:1});
 await admin(db,'beta-enroll',{uid:'t1',version:1});
 await self(db,'beta-report',{report});
 await self(db,'beta-report',{uid:'t1',email:'t1@example.invalid',report});
 assert.equal((await self(db,'beta-me')).reportCount,1);
 assert.equal((await self(db,'beta-delete',{email:'mismatch@example.invalid'})).error,'NOT_PARTICIPANT');
 assert.deepEqual(await self(db,'beta-delete'),{ok:true,deleted:1});
 assert.equal((await self(db,'beta-delete')).deleted,0);
 assert.equal((await self(db,'beta-report',{report})).error,'DAILY_REPORT');
 assert.equal((await self(db,'beta-me')).reportCount,0);
 assert.equal((await self(db,'beta-me',{uid:'t1',email:'t1@example.invalid'})).reportCount,1);
 assert.equal((await db.get('u:t0')).state,'pending');
 assert.equal((await self(db,'beta-report',{report},now+86400000)).ok,true);
});
test('admin deletion requires active gate and does not erase enrollment',async()=>{
 const db=await setup();
 await admin(db,'beta-enroll',{uid:'t0',version:1});
 await self(db,'beta-report',{report});
 assert.equal((await admin(db,'beta-delete-admin',{uid:'t0',version:1,sid:'wrong'})).error,'LOCKED');
 assert.equal((await admin(db,'beta-delete-admin',{uid:'t0',version:2})).error,'CONFLICT');
 assert.deepEqual(await admin(db,'beta-delete-admin',{uid:'t0',version:1}),{ok:true,deleted:1});
 assert.equal((await self(db,'beta-me')).state,'active');
 assert.equal((await self(db,'beta-me')).reportCount,0);
});
test('retention excludes expired feedback even before cleanup, then purges only pilot keys',async()=>{
 const db=await setup();
 await admin(db,'beta-enroll',{uid:'t0',version:1});
 await self(db,'beta-report',{report});
 await self(db,'beta-report',{report},now+86400000);
 await db.put('unrelated',{keep:true});
 assert.equal((await admin(db,'beta-list',{},now+RETENTION_MS)).rows[0].reports.length,1);
 assert.equal((await self(db,'beta-me',{},now+RETENTION_MS)).reportCount,1);
 assert.equal(await purgePilot(db,now+RETENTION_MS),now+RETENTION_MS+86400000);
 assert.equal((await db.list({prefix:'beta:r:'})).size,1);
 assert.equal(await purgePilot(db,now+PILOT_MS+RETENTION_MS),null);
 assert.equal((await db.list({prefix:'beta:'})).size,0);
 assert.equal((await db.get('u:t0')).state,'pending');
 assert.deepEqual(await db.get('unrelated'),{keep:true});
});
test('after end the professor can delete their feedback before expiry',async()=>{
 const db=await setup();
 await admin(db,'beta-enroll',{uid:'t0',version:1});
 await self(db,'beta-report',{report});
 await admin(db,'beta-end',{uid:'t0',version:1},now+1000);
 assert.equal((await self(db,'beta-delete',{},now+2000)).deleted,1);
 assert.equal((await self(db,'beta-me',{},now+2000)).state,'ended');
});
