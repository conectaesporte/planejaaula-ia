// Closed pilot: independent of AI approval and quotas. No automatic collection.
export const PILOT_LIMIT=10;
export const PILOT_MS=30*24*60*60*1000;
export const RETENTION_MS=90*24*60*60*1000;
const retentionEnd=row=>(row.ended||row.until)+RETENTION_MS;
const reportPrefix=uid=>'beta:r:'+uid+':';
const reportCurrent=(r,now)=>r.at+RETENTION_MS>now;
async function removeReports(tx,uid){
 const rows=await tx.list({prefix:reportPrefix(uid),limit:30});
 for(const key of rows.keys())await tx.delete(key);
 return rows.size;
}
// Only purge pilot keys. The staff directory, audit history and quotas are separate.
export async function purgePilot(db,now=Date.now()){
 return db.transaction(async tx=>{
  let next=null;
  const consider=when=>{next=next===null?when:Math.min(next,when)};
  const participants=await tx.list({prefix:'beta:u:',limit:PILOT_LIMIT+1});
  for(const [key,row] of participants){
   const end=retentionEnd(row);
   if(end<=now){await removeReports(tx,row.uid);await tx.delete(key);continue;}
   consider(end);
   const reports=await tx.list({prefix:reportPrefix(row.uid),limit:30});
   for(const [id,report] of reports){
    if(!reportCurrent(report,now))await tx.delete(id);else consider(report.at+RETENTION_MS);
   }
  }
  return next;
 });
}

export const reportTypes=['Sugestão de melhoria','Problema ou erro','Elogio','Experiência geral'];
export function pilotState(row,now=Date.now()){
 return !row?'none':row.ended?'ended':row.until<=now?'expired':'active';
}
export function reportInput(data,containsPersonal){
 if(data?.consent!==true||!reportTypes.includes(data.type)||typeof data.message!=='string')return null;
 const message=data.message.trim();
 const rating=data.rating??null;
 if(message.length<10||message.length>1200||containsPersonal(message)||!(rating===null||Number.isInteger(rating)&&rating>=1&&rating<=5))return null;
 return {message,type:data.type,rating};
}
export async function pilotSelf(db,input,now=Date.now()){
 const key='beta:u:'+input.uid;
 return db.transaction(async tx=>{
  const row=await tx.get(key);
  if(!row||row.email!==input.email||retentionEnd(row)<=now)return input.action==='beta-me'?{state:'none'}:{error:'NOT_PARTICIPANT'};
  const state=pilotState(row,now);
  if(input.action==='beta-me'){
   const reports=await tx.list({prefix:reportPrefix(row.uid),limit:30});
   return {state,until:row.until,reportCount:Array.from(reports.values()).filter(r=>reportCurrent(r,now)).length};
  }
  if(input.action==='beta-delete')return {ok:true,deleted:await removeReports(tx,row.uid)};
  if(state!=='active')return {error:'NOT_PARTICIPANT'};
  const day=Math.floor((now-row.started)/86400000);
  const reportKey='beta:r:'+input.uid+':'+String(day).padStart(2,'0');
  const old=await tx.get(reportKey);
  if(old){
   if(old.message===input.report.message&&old.type===input.report.type&&old.rating===input.report.rating)return {ok:true};
   return {error:'DAILY_REPORT'};
  }
  if(row.lastReportDay===day)return {error:'DAILY_REPORT'};
  await tx.put(key,{...row,lastReportDay:day});
  await tx.put(reportKey,{uid:row.uid,email:row.email,at:now,notice:'beta-feedback-v1',...input.report});
  return {ok:true};
 });
}
export async function pilotAdmin(db,input,{active,audit},now=Date.now()){
 return db.transaction(async tx=>{
  if(!active(await tx.get('session'),input))return {error:'LOCKED'};
  const all=await tx.list({prefix:'beta:u:',limit:PILOT_LIMIT+1});
  if(input.action==='beta-list'){
   const rows=[];
   for(const row of all.values()){
    if(retentionEnd(row)<=now)continue;
    const staff=await tx.get('u:'+row.uid);
    const reports=await tx.list({prefix:'beta:r:'+row.uid+':',limit:30});
    rows.push({...row,state:pilotState(row,now),aiState:staff?.email===row.email?staff.state:'changed',reports:Array.from(reports.values()).filter(r=>reportCurrent(r,now)).sort((a,b)=>b.at-a.at)});
   }
   return {rows,limit:PILOT_LIMIT};
  }
  const key='beta:u:'+input.uid;
  const old=all.get(key);
  if(input.action==='beta-enroll'){
   const staff=await tx.get('u:'+input.uid);
   if(old||!staff||staff.version!==input.version)return {error:'CONFLICT'};
   if(all.size>=PILOT_LIMIT)return {error:'PILOT_FULL'};
   await tx.put(key,{uid:staff.uid,email:staff.email,started:now,until:now+PILOT_MS,version:1});
   await audit(tx,input.owner,input.action,staff.email);
   return {ok:true};
  }
  if(input.action==='beta-delete-admin'){
   if(!old||old.version!==input.version||retentionEnd(old)<=now)return {error:'CONFLICT'};
   const deleted=await removeReports(tx,old.uid);
   await audit(tx,input.owner,input.action,old.email);
   return {ok:true,deleted};
  }
  if(input.action==='beta-end'){
   if(!old||old.version!==input.version||pilotState(old,now)!=='active')return {error:'CONFLICT'};
   await tx.put(key,{...old,ended:now,version:old.version+1});
   await audit(tx,input.owner,input.action,old.email);
   return {ok:true};
  }
  return {error:'INVALID'};
 });
}
