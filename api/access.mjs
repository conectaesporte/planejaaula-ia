import {createRemoteJWKSet, jwtVerify} from 'jose';
import {reportInput} from './pilot.mjs';
import {publicUsage} from './global.mjs';
const project='planejaaula-ia';
const keys=createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
export async function identity(request,env,verify=jwtVerify){
  const bearer=request.headers.get('Authorization')?.match(/^Bearer ([^\s]+)$/i);
  if(!bearer||bearer[1].length>8192)return {status:401};
  let claims;
  try {
    ({payload:claims}=await verify(bearer[1],keys,{
      issuer:'https://securetoken.google.com/'+project,audience:project,
      algorithms:['RS256'],requiredClaims:['sub','iat','exp','auth_time'],maxTokenAge:'1h',clockTolerance:5
    }));
  }catch{return {status:401}}
  const uid=claims.sub;
  if(typeof uid!=='string'||!uid||uid.length>128||claims.aud!==project||
    !Number.isSafeInteger(claims.auth_time)||claims.auth_time>Math.floor(Date.now()/1000)+5||
    claims.email_verified!==true||claims.firebase?.sign_in_provider!=='google.com')return {status:403};
  const email=typeof claims.email==='string'?claims.email.toLowerCase():'';
  return {status:200,uid,email,authTime:claims.auth_time,admin:!!email&&email===env.ADMIN_GOOGLE_EMAIL&&uid===env.ADMIN_UID};
}
export async function teacher(request,env,verify=jwtVerify){
  const who=await identity(request,env,verify);
  if(who.status!==200)return who;
  const {uid}=who;
  if(env.DIRECTORY){
    try{
      const record=await directory(env).lookup(uid);
      return record?.state==='approved'&&record.email===who.email?{status:200,uid}:{status:403};
    }catch{return {status:503}}
  }
  return {status:503};
}
export const limit=5;
export function globalQuota(env){
 const pool=env.GLOBAL_QUOTA;
 return pool.get(pool.idFromName('redeprof-v1'));
}
async function consumption(env,uid){
 const res=await globalQuota(env).fetch('https://quota.internal/',{method:'POST',body:JSON.stringify({uid})});
 if(!res.ok)throw Error('quota');
 return publicUsage(await res.json());
}
export function dayKey(now){
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}
export class TeacherQuota {
  constructor(state){this.storage=state.storage}
  async fetch(request){
    const day=dayKey(new Date());
    const result=await this.storage.transaction(async tx=>{
      const record=await tx.get('daily');
      const used=record?.day===day?record.count:0;
      if(used>=limit)return {allowed:false,remaining:0,used};
      if(request.method==='POST')await tx.put('daily',{day,count:used+1});
      return {allowed:true,used,remaining:limit-used-(request.method==='POST'?1:0)};
    });
    return Response.json(result);
  }
}
export function sensitive(text){
  const normalized=text.normalize('NFKC').replace(/[\u200B-\u200F\uFEFF]/g,'');
  return /(?:alun[oa]|estudante|criança|discente)\s*[:=-]?\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúãõçâêô]+\b/u.test(normalized)
    || /(?:^|\s)(?:rua|avenida|travessa|av\.)\s+[^\n,]{2,60},?\s+\d+|\b(?:cep|rg|ra|responsável|laudo|diagnóstico|nascimento|celular|whatsapp|nome completo|escola|turma|alun[oa])\s*[:=]\s*\S|\b\d{5}-\d{3}\b|\b\d{1,2}[./-]\d{1,2}[./-](?:19|20)\d\d\b|\b\d{4,5}-\d{4}\b|\b(?:cpf|matrícula)\s+\d|[^\s@]+@[^\s@]+/iu.test(normalized)
    || /[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b|(?:\+55\s*)?\(?\d{2}\)?[ -]?9?\d{4}[- ]?\d{4}\b|(?:nome do aluno|nome da aluna|matr[ií]cula|cpf|telefone|endere[çc]o residencial)\s*[:=]\s*\S/i.test(normalized);
}

function directory(env){
 const db=env.DIRECTORY.get(env.DIRECTORY.idFromName('staff-v1'));
 const call=async data=>{
   const r=await db.fetch('https://directory.internal/',{method:'POST',body:JSON.stringify(data)});
   if(!r.ok)throw Error('directory');
   return r.json();
 };
 return {call,lookup:uid=>call({action:'lookup',uid})};
}
export async function manage(request,env,reply,verify){
 const who=await identity(request,env,verify);
 if(who.status!==200)return reply({},who.status);
 const admin=new URL(request.url).pathname==='/admin';
 if(!who.email||admin&&!who.admin)return reply({},403);
 if(!env.DIRECTORY||!env.ADMIN_GOOGLE_EMAIL)return reply({},503);
 const reader=request.body?.getReader();
 if(!reader)return reply({},400);
 let raw='',size=0,data;
 const decoder=new TextDecoder();
 for(;;){
   const {done,value}=await reader.read();if(done)break;
   size+=value.length;if(size>(admin?32768:8192)){await reader.cancel();return reply({},413)}
   raw+=decoder.decode(value,{stream:true});
 }
 try{data=JSON.parse(raw+decoder.decode())}catch{return reply({},400)}
 const {action,uid,version,cursor=''}=data||{};
 const staff=directory(env);
 if(!admin){
   if(['beta-me','beta-report','beta-delete'].includes(action)){
     const origin=request.headers.get('Origin');
     if(!['https://planejaaula-ia.web.app','https://conectaesporte.github.io','https://redeprof.com.br','https://www.redeprof.com.br'].includes(origin))return reply({},403);
     const report=action==='beta-report'?reportInput(data,sensitive):null;
     if(action==='beta-report'&&!report)return reply({error:'INVALID_REPORT'},422);
     if(action==='beta-delete'&&data.confirm!==true)return reply({},400);
     const result=await staff.call({action,uid:who.uid,email:who.email,report});
     return reply(result,result.error==='DAILY_REPORT'?429:result.error?403:200);
   }
   if(!['me','request'].includes(action))return reply({},400);
   const record=action==='request'?await staff.call({action,uid:who.uid,email:who.email}):await staff.lookup(who.uid);
   let usage={used:0,attempts:[],untracked:0};
   if(record?.state==='approved'&&record.email===who.email){
     usage=await consumption(env,who.uid);
   }
   return reply({admin:who.admin,...usage,state:record&&record.email!==who.email?'changed':record?.state||'new'});
 }
 const origin=request.headers.get('Origin');
 if(!env.ADMIN_ORIGIN||origin!==env.ADMIN_ORIGIN)return reply({},403);
 const context={action,owner:who.uid,authTime:who.authTime,origin,sid:typeof data.sid==='string'?data.sid:'',proof:data.proof};
 const gateResult=r=>reply(r,r.error?403:200);
 if(['open','audit','lock','beta-list'].includes(action))return gateResult(await staff.call(context));
 if(['beta-enroll','beta-end','beta-delete-admin'].includes(action)&&typeof uid==='string'&&uid.length>0&&uid.length<=128&&Number.isSafeInteger(version)){
   const result=await staff.call({...context,uid,version});
   return reply(result,['CONFLICT','PILOT_FULL'].includes(result.error)?409:result.error?403:200);
 }
 if(action==='list'&&typeof cursor==='string'&&cursor.length<=128){
   const page=await staff.call({...context,cursor});
   if(page.error)return gateResult(page);
   await Promise.all(page.rows.map(async row=>{
     Object.assign(row,await consumption(env,row.uid));
   }));
   const stats=await globalQuota(env).fetch('https://quota.internal/');
   if(!stats.ok)throw Error('quota');
   page.global=await stats.json();
   return reply(page);
 }
 if(['approve','deny','restore','suspend'].includes(action)&&typeof uid==='string'&&uid.length>0&&uid.length<=128&&Number.isSafeInteger(version)){
   const row=await staff.call({...context,uid,version});
   if(row?.error||row?.options)return gateResult(row);
   return row?reply({ok:true}):reply({},409);
 }
 return reply({},400);
}
