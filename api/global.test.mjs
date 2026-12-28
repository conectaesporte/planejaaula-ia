import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GlobalQuota,budget,summary,publicUsage} from './global.mjs';
function setup(legacy=0){
 const store=new Map();
 const db={get:k=>store.get(k),put:(k,v)=>store.set(k,v),transaction:fn=>fn(db)};
 const quota=new GlobalQuota({storage:db},{TEACHER_QUOTA:{idFromName:u=>u,get:()=>({fetch:()=>Response.json({used:legacy})})}});
 const send=async(input)=>(await quota.fetch(new Request('https://internal/',{method:'POST',body:JSON.stringify(input)}))).json();
 const call=(uid,reserve=true,id)=>send({uid,reserve,id});
 return {store,call,quota,send};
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
 assert.equal((await health.json()).revision,'global-400-v3');
 for(const path of ['/generate','/access','/admin']){
  const response=await worker.fetch(new Request('https://preview.invalid'+path,{method:'POST'}),env);
  assert.equal(response.status,503);
  assert.match((await response.json()).error,/Prévia isolada/);
 }
});

test('reserva com mesmo identificador é idempotente durante concorrência e após conclusão',async()=>{
 const {call,send,store}=setup();
 const id=crypto.randomUUID();
 const results=await Promise.all(Array.from({length:8},()=>call('a',true,id)));
 assert.equal(results.filter(r=>r.allowed).length,1);
 assert.equal(results.filter(r=>r.code==='DUPLICATE_REQUEST').length,7);
 const {day}=results.find(r=>r.allowed);
 assert.equal((await send({uid:'a',complete:true,id,day,status:'succeeded'})).updated,true);
 assert.equal((await send({uid:'a',complete:true,id,day,status:'failed'})).updated,false);
 assert.equal((await call('a',true,id)).code,'DUPLICATE_REQUEST');
 assert.equal((await call('a',false)).count,1);
 assert.equal(store.get('usage').used,1);
 assert.equal(publicUsage(await call('a',false)).attempts[0].status,'succeeded');
 assert.equal((await call('b',true,id)).allowed,true);
});
test('histórico não inventa desfecho dos usos anteriores e não expõe ids ou conteúdo',async()=>{
 const {call}=setup(2);
 const id=crypto.randomUUID();
 await call('a',true,id);
 const u=publicUsage(await call('a',false));
 assert.equal(u.used,3);assert.equal(u.untracked,2);
 assert.deepEqual(Object.keys(u.attempts[0]).sort(),['at','status']);
 assert.equal(u.attempts[0].status,'reserved');
 assert.ok(!JSON.stringify(u).includes(id));
});
test('identificador inválido ou conclusão de outro usuário não altera cota',async()=>{
 const {call,send,store}=setup();
 assert.equal((await send({uid:'a',reserve:true,id:'bad'})).error,'INVALID_ATTEMPT');
 assert.equal(store.size,0);
 const id=crypto.randomUUID(),r=await call('a',true,id);
 assert.equal((await send({uid:'b',complete:true,id,day:r.day,status:'succeeded'})).updated,false);
 assert.equal((await send({uid:'a',complete:true,id,day:r.day,status:'invented'})).error,'INVALID_ATTEMPT');
 assert.equal((await send({uid:'a',complete:true,id,day:'2025-01-01',status:'failed'})).updated,false);
 assert.equal((await call('a',false)).attempts[0].status,'reserved');
});
test('worker simulado não consulta provedor nem reserva novamente para o mesmo id',async()=>{
 const {createWorker}=await import('./worker.js');
 const {quota,call,store}=setup();
 let provider=0,checks=0;
 const worker=createWorker({teacherCheck:async()=>{checks++;return {status:200,uid:'a'}},providerFetch:async()=>{provider++;return Response.json({candidates:[{content:{parts:[{text:'Plano fictício'}]}}]})}});
 const env={GEMINI_API_KEY:'ficticia',TEACHER_QUOTA:{},GLOBAL_QUOTA:{idFromName:v=>v,get:()=>({fetch:(url,opts)=>quota.fetch(new Request(url,opts))})}};
 const request=id=>new Request('https://worker.invalid/generate',{method:'POST',body:JSON.stringify({prompt:'Jogos cooperativos',requestId:id})});
 const id=crypto.randomUUID(),a=await worker.fetch(request(id),env),b=await worker.fetch(request(id),env);
 assert.equal(a.status,200);assert.equal((await a.json()).text,'Plano fictício');
 assert.equal(b.status,409);assert.equal((await b.json()).code,'DUPLICATE_REQUEST');
 assert.equal(provider,1);assert.equal(store.get('usage').used,1);
 assert.equal(publicUsage(await call('a',false)).attempts[0].status,'succeeded');
});
test('worker registra falha, timeout incerto e interrupção antes do provedor sem estorno automático',async()=>{
 const {createWorker}=await import('./worker.js');
 const {quota,call}=setup();
 const env={GEMINI_API_KEY:'ficticia',TEACHER_QUOTA:{},GLOBAL_QUOTA:{idFromName:v=>v,get:()=>({fetch:(url,opts)=>quota.fetch(new Request(url,opts))})}};
 let provider=0;
 const cases=[
  {check:async()=>({status:200,uid:'a'}),provider:async()=>{provider++;return Response.json({}, {status:503})},status:503},
  {check:async()=>({status:200,uid:'a'}),provider:async()=>{provider++;throw new DOMException('timeout','AbortError')},status:504},
  {check:(()=>{let n=0;return async()=>++n===1?{status:200,uid:'a'}:{status:403}})(),provider:async()=>{provider++;throw Error('não deveria chamar')},status:403}];
 for(const c of cases){
  const w=createWorker({teacherCheck:c.check,providerFetch:c.provider});
  const r=await w.fetch(new Request('https://worker.invalid/generate',{method:'POST',body:JSON.stringify({prompt:'Jogos cooperativos',requestId:crypto.randomUUID()})}),env);
  assert.equal(r.status,c.status);
 }
 assert.equal(provider,2);
 const u=publicUsage(await call('a',false));assert.equal(u.used,3);assert.deepEqual(u.attempts.map(a=>a.status),['failed','unconfirmed','not_sent']);
});

test('consulta autenticada mostra somente histórico da própria conta e não permite consultar UID informado',async()=>{
 const {manage}=await import('./access.mjs');
 const {quota,call,send}=setup();
 const id=crypto.randomUUID(),r=await call('a',true,id);
 await send({uid:'a',complete:true,id,day:r.day,status:'succeeded'});
 await call('b',true,crypto.randomUUID());await call('b',true,crypto.randomUUID());
 const env={ADMIN_UID:'admin',ADMIN_ORIGIN:'https://planejaaula-ia.web.app',ADMIN_GOOGLE_EMAIL:'admin@example.invalid',
   DIRECTORY:{idFromName:v=>v,get:()=>({fetch:async(url,opts)=>{const input=JSON.parse(opts.body);return Response.json({uid:input.uid,email:input.uid+'@example.invalid',state:'approved'})}})},
   GLOBAL_QUOTA:{idFromName:v=>v,get:()=>({fetch:(url,opts)=>quota.fetch(new Request(url,opts))})}};
 const verify=async()=>({payload:{aud:'planejaaula-ia',sub:'a',email:'a@example.invalid',email_verified:true,auth_time:Math.floor(Date.now()/1000),firebase:{sign_in_provider:'google.com'}}});
 const req=path=>new Request('https://worker.invalid/'+path,{method:'POST',headers:{Authorization:'Bearer fake',Origin:env.ADMIN_ORIGIN},body:JSON.stringify({action:path==='access'?'me':'list',uid:'b'})});
 const reply=(data,status=200)=>({data,status});
 const me=await manage(req('access'),env,reply,verify);
 assert.equal(me.status,200);assert.equal(me.data.used,1);assert.equal(me.data.attempts.length,1);
 assert.equal(me.data.attempts[0].status,'succeeded');
 assert.ok(!JSON.stringify(me.data).includes(id));
 assert.equal((await manage(req('admin'),env,reply,verify)).status,403);
});
