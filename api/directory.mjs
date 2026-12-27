import {authorize,active,audit} from './gate.mjs';
import {pilotSelf,pilotAdmin,purgePilot,RETENTION_MS} from './pilot.mjs';
export class StaffDirectory {
 constructor(ctx){this.db=ctx.storage;this.ctx=ctx}
 async ensureCleanup(){
   // Establish an alarm before accepting any new pilot data. Do not postpone an existing alarm.
   await this.ctx.blockConcurrencyWhile(async()=>{
     const now=Date.now(),scheduled=await this.db.getAlarm();
     if(scheduled===null||scheduled>now+RETENTION_MS)await this.db.setAlarm(now+RETENTION_MS);
   });
 }
 async alarm(){
   await this.ctx.blockConcurrencyWhile(async()=>{
     const next=await purgePilot(this.db);
     if(next!==null)await this.db.setAlarm(Math.max(Date.now()+1000,next));
   });
 }
 async fetch(req){
   const input=await req.json();
   const {action,uid,email,version,cursor}=input;
   if(['beta-me','beta-report','beta-delete'].includes(action)){
     if(action==='beta-report')await this.ensureCleanup();
     return Response.json(await pilotSelf(this.db,input));
   }
   if(!['request','lookup'].includes(action)){
     const result=await authorize(this.db,input);
     if(!result.ok)return Response.json(result);
   }
   if(['beta-list','beta-enroll','beta-end','beta-delete-admin'].includes(action)){
     if(action==='beta-enroll')await this.ensureCleanup();
     if(action==='beta-list'||action==='beta-enroll')await purgePilot(this.db);
     return Response.json(await pilotAdmin(this.db,input,{active,audit}));
   }
   if(action==='audit'){
     return Response.json({events:Array.from((await this.db.list({prefix:'log:',reverse:true,limit:50})).values())});
   }
   const key='u:'+uid;
   if(action==='list'){
     const rows=Array.from((await this.db.list({prefix:'u:',startAfter:'u:'+cursor,limit:21})).values());
     return Response.json({rows:rows.slice(0,20),next:rows.length>20?rows[19].uid:''});
   }
   const result=await this.db.transaction(async tx=>{
     const old=await tx.get(key);
     if(action==='lookup')return old||null;
     if(action==='request'&&old)return old;
     if(action!=='request'&&(!old||old.version!==version))return null;
     if(action==='approve'&&old.state!=='pending'||action==='restore'&&old.state!=='suspended'||action==='suspend'&&old.state!=='approved'||action==='deny'&&old.state!=='pending')return null;
     const state={approve:'approved',restore:'approved',deny:'suspended',suspend:'suspended',request:'pending'}[action];
     if(!state)return null;
     const changed=Date.now();
     const row={uid,email:old?.email||email,state,changed,version:(old?.version||0)+1};
     if(action!=='request'){
       const session=await tx.get('session');
       if(!active(session,input))return {error:'LOCKED'};
       await audit(tx,input.owner,action,old.email);
     }
     await tx.put(key,row);
     return row;
   });
   return Response.json(result);
 }
}
