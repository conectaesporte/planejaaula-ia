import {test} from 'node:test';
import assert from 'node:assert/strict';
import {teacher,TeacherQuota,sensitive,dayKey} from './access.mjs';
import worker from './worker.js';
const req=new Request('https://example.org/generate',{headers:{authorization:'Bearer ficticio'}});
const env={DIRECTORY:{idFromName:n=>n,get:()=>({fetch:async(url,{body})=>Response.json(JSON.parse(body).uid==='alice'?{state:'approved',email:'alice@example.org'}:null)})}};
const payload={sub:'alice',email:'alice@example.org',email_verified:true,auth_time:Math.floor(Date.now()/1000),aud:'planejaaula-ia',firebase:{sign_in_provider:'google.com'}};
test('apenas conta aprovada, Google e e-mail confirmado',async()=>{
 const verify=async(t,k,options)=>{assert.equal(options.audience,'planejaaula-ia');assert.equal(options.issuer,'https://securetoken.google.com/planejaaula-ia');assert.deepEqual(options.algorithms,['RS256']);return {payload}};
 assert.equal((await teacher(req,env,verify)).uid,'alice');
 for(const change of [{sub:'bob'},{email_verified:false},{firebase:{sign_in_provider:'password'}},{aud:'outro'}]){
  assert.equal((await teacher(req,env,async()=>({payload:{...payload,...change}}))).status,403);
 }
 assert.equal((await teacher(req,{},verify)).status,503);
 assert.equal((await teacher(req,env,async()=>{throw Error()})).status,401);
});
test('sem login nem chamadas ao Gemini',async()=>{
 const r=await worker.fetch(new Request(req.url,{method:'POST'}),{GEMINI_API_KEY:'ficticio',TEACHER_QUOTA:{}});
 assert.equal(r.status,401);
});
test('10 por dia, isoladas e serializadas por usuário',async()=>{
 function counter(){let lock=Promise.resolve();const data=new Map();return new TeacherQuota({storage:{transaction(callback){return lock=lock.then(()=>callback({get:k=>data.get(k),put:(k,v)=>data.set(k,v)}))}}})}
 const alice=counter(),bob=counter();
 const debit=async c=>(await c.fetch({method:'POST'})).json();
 const calls=await Promise.all(Array.from({length:15},()=>debit(alice)));
 assert.equal(calls.filter(r=>r.allowed).length,10);assert.equal(calls[9].remaining,0);
 assert.equal((await debit(bob)).remaining,9);
 assert.notEqual(dayKey(new Date('2026-12-20T02:59:59Z')),dayKey(new Date('2026-12-20T03:00:00Z')));
});
test('triagem de dados pessoais',()=>{
 for(const value of ['exemplo@example.invalid','Matrícula: exemplo','CPF: exemplo','(00) 90000-0000','Nome do aluno: fictício'])assert(sensitive(value));
 assert(!sensitive('Plano de Ciências de 50 minutos sobre evaporação'));
});
