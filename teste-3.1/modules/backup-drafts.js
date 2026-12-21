// A backup must cover all three draft slots without discarding older files.
export const draftSlots=base=>[base,base+':2',base+':3'];
export const BACKUP_V1='planejaaula-backup-v1';
export const BACKUP_V2='planejaaula-backup-v2';
export const BACKUP_V3='planejaaula-backup-v3';
export function normalizeDraftSlots(data,format,normalize){
 if(format===BACKUP_V1)return [normalize(data.rascunho),null,null];
 if(![BACKUP_V2,BACKUP_V3].includes(format)||!Array.isArray(data.rascunhos)||data.rascunhos.length!==3)
  throw Error('O backup deve conter os três espaços de rascunho.');
 return data.rascunhos.map(normalize);
}
// Match each saved draft once; identical content in separate source slots is allowed.
// Preserve every occupied destination slot, filling empty slots only.
export function planDraftRestore(incoming,current){
 if(!Array.isArray(incoming)||incoming.length!==3||!Array.isArray(current)||current.length!==3)throw Error('Espaços de rascunho inválidos.');
 const matched=new Set(),pending=[],writes=[],reserved=new Set();
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 let identical=0;
 incoming.forEach((draft,slot)=>{
  if(draft===null)return;
  const index=[slot,...[0,1,2].filter(i=>i!==slot)].find(i=>!matched.has(i)&&current[i]!==null&&same(current[i],draft));
  if(index!==undefined){matched.add(index);identical++;}else pending.push({slot,draft});
 });
 // First give incoming items their original slot when it is available.
 for(const item of pending){if(current[item.slot]===null){reserved.add(item.slot);writes.push(item);}}
 let blocked=0;
 for(const item of pending){
  if(writes.includes(item))continue;
  const slot=[0,1,2].find(i=>current[i]===null&&!reserved.has(i));
  if(slot===undefined){blocked++;continue;}
  reserved.add(slot);writes.push({slot,draft:item.draft});
 }
 return {writes,identical,blocked};
}
