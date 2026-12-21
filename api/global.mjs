import {dayKey,limit} from './access.mjs';
export const daily=400, minute=15;
const windowMs=61000;
const pacific=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'});
export function budget(record,now){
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
   if(!input.reserve)return Response.json(await this.read(input.uid));
   if(this.pending>=minute)return Response.json({allowed:false,code:'QUEUE_FULL'});
   this.pending++;
   const until=Date.now()+63000;
   const work=this.tail.then(()=>this.admit(input.uid,until));
   this.tail=work.catch(()=>{});
   try{return Response.json(await work)}finally{this.pending--}
 }
 async read(uid){
   const day=dayKey(Date.now());
   const cached=await this.db.get('u:'+uid);
   if(cached?.day===day)return cached;
   // Carry forward reservations from the previous version until the local reset.
   const pool=this.env.TEACHER_QUOTA;
   const legacy=await pool.get(pool.idFromName(uid)).fetch('https://quota.internal/');
   if(!legacy.ok)throw Error('unavailable');
   const {used}=await legacy.json();
   if(!Number.isSafeInteger(used)||used<0)throw Error('quota');
   return {day,count:used};
 }
 async admit(uid,until){
   while(Date.now()<until){
     const initial=await this.read(uid);
     const result=await this.db.transaction(async tx=>{
       const [prev,current]=await Promise.all([tx.get('usage'),tx.get('u:'+uid)]);
       const now=Date.now(),state=budget(prev,now);
       const user=current?.day===state.local?current:initial;
       if(user.day!==state.local)return {retry:true};
       if(user.count>=limit)return {allowed:false,code:'DAILY_LIMIT'};
       if(!summary(state).remaining)return {allowed:false,code:'GLOBAL_LIMIT'};
       if(state.recent.length>=minute)return {wait:state.recent[0]+windowMs-now};
       if(now>=until)return {allowed:false,code:'QUEUE_FULL'};
       state.used++;state.upstream++;state.recent.push(now);
       await tx.put('usage',state);
       await tx.put('u:'+uid,{day:state.local,count:user.count+1});
       return {allowed:true,remaining:limit-user.count-1};
     });
     if(result.retry)continue;
     if(!result.wait)return result;
     if(Date.now()+result.wait>=until)break;
     await new Promise(r=>setTimeout(r,result.wait));
   }
   return {allowed:false,code:'QUEUE_FULL'};
 }
}
