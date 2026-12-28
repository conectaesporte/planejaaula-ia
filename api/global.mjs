import {dayKey,limit} from './access.mjs';
export const daily=400, minute=12;
const windowMs=61000;
const validCount=n=>Number.isSafeInteger(n)&&n>=0;
const validDay=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s);
export const validRequestId=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(s);
const outcomes=new Set(['reserved','succeeded','failed','not_sent','unconfirmed']);
const finalOutcomes=new Set(['succeeded','failed','not_sent','unconfirmed']);
function validAttempts(record){
 const a=record.attempts;
 if(a===undefined)return true; // existing counters contain no attempt detail
 return Array.isArray(a)&&a.length<=Math.min(limit,record.count)&&new Set(a.map(x=>x?.id)).size===a.length&&
  a.every(x=>x&&validRequestId(x.id)&&validCount(x.at)&&dayKey(x.at)===record.day&&outcomes.has(x.status));
}
export function publicUsage(record){
 assertDaily(record);
 const attempts=(record.attempts||[]).map(({at,status})=>({at,status}));
 return {used:record.count,attempts,untracked:record.count-attempts.length};
}
function assertDaily(record){
 if(!record||!validDay(record.day)||!validCount(record.count)||!validAttempts(record))throw Error('quota-state');
}
const pacific=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'});
export function budget(record,now){
 if(record!=null&&(!validDay(record.local)||!validDay(record.provider)||!validCount(record.used)||!validCount(record.upstream)||!Array.isArray(record.recent)||!record.recent.every(validCount)))throw Error('quota-state');
 const local=dayKey(now),provider=pacific.format(now);
 const state={local,provider,used:record?.local===local?record.used:0,
   upstream:record?.provider===provider?record.upstream:0,
   recent:(record?.recent||[]).filter(t=>now-t<windowMs)};
 return state;
}
export function summary(state){
 return {used:state.used,providerUsed:state.upstream,cap:daily,
 remaining:Math.max(0,daily-Math.max(state.used,state.upstream)),
 minute:state.recent.length,minuteCap:minute};
}
export class GlobalQuota {
 constructor(ctx,env){
   this.db=ctx.storage;this.env=env;this.tail=Promise.resolve();this.pending=0;
 }
 async fetch(req){
   if(req.method==='GET')return Response.json({...summary(budget(await this.db.get('usage'),Date.now())),queue:this.pending});
   const input=await req.json();
   if(input.complete===true){
     if(!validRequestId(input.id)||!validDay(input.day)||!finalOutcomes.has(input.status))return Response.json({error:'INVALID_ATTEMPT'},{status:400});
     return Response.json(await this.complete(input.uid,input.id,input.day,input.status));
   }
   if(!input.reserve)return Response.json(await this.read(input.uid));
   const id=input.id===undefined?crypto.randomUUID():input.id;
   if(!validRequestId(id))return Response.json({error:'INVALID_ATTEMPT'},{status:400});
   if(this.pending>=minute)return Response.json({allowed:false,code:'QUEUE_FULL'});
   this.pending++;
   const until=Date.now()+63000;
   const work=this.tail.then(()=>this.admit(input.uid,until,id));
   this.tail=work.catch(()=>{});
   try{return Response.json(await work)}finally{this.pending--}
 }
 async read(uid){
   const day=dayKey(Date.now());
   const cached=await this.db.get('u:'+uid);
   if(cached!=null)assertDaily(cached);
   if(cached?.day===day)return cached;
   // Carry forward reservations from the previous version until the local reset.
   const pool=this.env.TEACHER_QUOTA;
   const legacy=await pool.get(pool.idFromName(uid)).fetch('https://quota.internal/');
   if(!legacy.ok)throw Error('unavailable');
   const {used}=await legacy.json();
   if(!Number.isSafeInteger(used)||used<0)throw Error('quota');
   return {day,count:used};
 }
 async complete(uid,id,day,status){
   return this.db.transaction(async tx=>{
     const record=await tx.get('u:'+uid);
     if(record==null)return {updated:false};
     assertDaily(record);
     if(record.day!==day)return {updated:false};
     const attempts=record.attempts||[],index=attempts.findIndex(a=>a.id===id);
     if(index<0||attempts[index].status!=='reserved')return {updated:false};
     const next=attempts.map((a,i)=>i===index?{...a,status}:a);
     await tx.put('u:'+uid,{...record,attempts:next});
     return {updated:true};
   });
 }
 async admit(uid,until,id){
   while(Date.now()<until){
     const initial=await this.read(uid);
     const result=await this.db.transaction(async tx=>{
       const [prev,current]=await Promise.all([tx.get('usage'),tx.get('u:'+uid)]);
       const now=Date.now(),state=budget(prev,now);
       if(current!=null)assertDaily(current);
       const user=current?.day===state.local?current:initial;
       assertDaily(user);
       if(user.day!==state.local)return {retry:true};
       if((user.attempts||[]).some(a=>a.id===id)||(current?.day!==state.local&&(current?.attempts||[]).some(a=>a.id===id)))return {allowed:false,code:'DUPLICATE_REQUEST'};
       if(user.count>=limit)return {allowed:false,code:'DAILY_LIMIT'};
       if(!summary(state).remaining)return {allowed:false,code:'GLOBAL_LIMIT'};
       if(state.recent.length>=minute)return {wait:state.recent[0]+windowMs-now};
       if(now>=until)return {allowed:false,code:'QUEUE_FULL'};
       state.used++;state.upstream++;state.recent.push(now);
       await tx.put('usage',state);
       await tx.put('u:'+uid,{day:state.local,count:user.count+1,attempts:[...(user.attempts||[]),{id,at:now,status:'reserved'}]});
       return {allowed:true,remaining:limit-user.count-1,day:state.local};
     });
     if(result.retry)continue;
     if(!result.wait)return result;
     if(Date.now()+result.wait>=until)break;
     await new Promise(r=>setTimeout(r,result.wait));
   }
   return {allowed:false,code:'QUEUE_FULL'};
 }
}
