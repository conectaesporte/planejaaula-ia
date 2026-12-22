import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GlobalQuota,budget,summary} from './global.mjs';
function setup(legacy=0){
 const store=new Map();
 const db={get:k=>store.get(k),put:(k,v)=>store.set(k,v),transaction:fn=>fn(db)};
 const quota=new GlobalQuota({storage:db},{TEACHER_QUOTA:{idFromName:u=>u,get:()=>({fetch:()=>Response.json({used:legacy})})}});
 const call=async(uid,reserve=true)=>(await quota.fetch(new Request('https://internal/',{method:'POST',body:JSON.stringify({uid,reserve})}))).json();
 return {store,call,quota};
}
test('mantém as reservas do mesmo dia durante a migração',async()=>{
 const {call}=setup(2);
 assert.equal((await call('a',false)).count,2);
 assert.equal((await call('a')).remaining,2);
 await call('a');await call('a');
 assert.equal((await call('a')).code,'DAILY_LIMIT');
 assert.equal((await call('b',false)).count,2);
});
test('limite global bloqueia antes de descontar do professor',async()=>{
 const {call,store}=setup();
 for(let i=0;i<400;i++){
   if(i%12===0&&i)store.get('usage').recent=[];
   assert((await call('u'+Math.floor(i/5))).allowed);
 }
 assert.equal((await call('outro')).code,'GLOBAL_LIMIT');
 assert.equal((await call('outro',false)).count,0);
 assert.equal(summary(store.get('usage')).remaining,0);
});
test('as duas viradas são independentes e não limpam o controle por minuto',()=>{
 const start=Date.parse('2026-12-20T02:59:59Z');
 const r={...budget(null,start),used:400,upstream:400,recent:[start]};
 const b=budget(r,start+2000);
 assert.deepEqual([b.used,b.upstream,b.recent.length,summary(b).remaining],[0,400,1,0]);
 const p=budget({...b,used:7},Date.parse('2026-12-20T08:00:00Z'));
 assert.deepEqual([p.used,p.upstream,p.recent.length,summary(p).remaining],[7,0,0,393]);
});
test('fila limitada e contagem concorrente ficam consistentes',async()=>{
 const {call,store}=setup();
 const first=await Promise.all(Array.from({length:24},(_,i)=>call('t'+i)));
 assert.equal(first.filter(r=>r.allowed).length,12);
 assert.equal(first.filter(r=>r.code==='QUEUE_FULL').length,12);
 assert.equal(store.get('usage').used,12);
 store.get('usage').recent=Array(12).fill(Date.now()-60900);
 assert((await call('late')).allowed);
 assert.equal(store.get('usage').recent.length,1);
});

test('estado global inválido bloqueia novas reservas sem modificar os registros',async()=>{
 const {call,store}=setup();
 for(const change of [{used:-1},{upstream:NaN},{recent:null},{local:undefined},{recent:[null]}]){
   const record={...budget(null,Date.now()),...change};
   store.set('usage',record);
   await assert.rejects(call('a'),/quota-state/);
   assert.equal(store.get('usage'),record);
   assert.equal(store.has('u:a'),false);
 }
});
test('cota pessoal inválida não permite reserva nem consulta',async()=>{
 const {call,store}=setup();
 const record={day:budget(null,Date.now()).local,count:undefined};
 store.set('u:a',record);
 await assert.rejects(call('a',false),/quota-state/);
 await assert.rejects(call('a'),/quota-state/);
 assert.equal(store.get('u:a'),record);
 assert.equal(store.has('usage'),false);
});
test('falha na cota legada não inicia consumo global',async()=>{
 const {call,store}=setup(-1);
 await assert.rejects(call('a'),/quota/);
 assert.equal(store.size,0);
});

test('teto interno conserva margem em relação às cotas gratuitas verificadas',()=>{
 const s=summary(budget(null,Date.now()));
 assert.equal(s.cap,400);
 assert.equal(s.minuteCap,12);
 assert(s.cap<500&&s.minuteCap<15);
});


test('prévia isolada permite saúde e impede rotas de geração e administração',async()=>{
 const {default:worker}=await import('./worker.js');
 const env={REDEPROF_PREVIEW:'1'};
 const health=await worker.fetch(new Request('https://preview.invalid/health'),env);
 assert.equal(health.status,200);
 assert.equal((await health.json()).revision,'global-400-v2');
 for(const path of ['/generate','/access','/admin']){
  const response=await worker.fetch(new Request('https://preview.invalid'+path,{method:'POST'}),env);
  assert.equal(response.status,503);
  assert.match((await response.json()).error,/Prévia isolada/);
 }
});
