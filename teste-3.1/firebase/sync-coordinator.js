// Dependency-injected coordinator; no automatic startup or Firebase activation.
export function createSyncCoordinator({queue,cloud,budget}={}){
 if(!queue||!cloud||!budget)throw Error('Dependências necessárias');
 let busy=false,closed=false;
 return Object.freeze({
 async flushOne({confirmed=false}={}){
  if(confirmed!==true||closed||busy)throw Error('Operação não autorizada');
  busy=true;
  try{
   const entry=queue.list()[0];if(!entry)return {status:'empty'};
   const reservation=budget.reserve({key:entry.collection+':'+entry.record.id,reads:5,writes:5});
   if(!reservation.allowed)return {status:'limited',reason:reservation.reason};
   const result=await cloud.createIfAbsent(entry.collection,entry.record,{confirmed:true});
   if(closed)return {status:'session-ended'};
   if(result.conflict)return {status:'conflict',token:entry.token};
   if(result.created!==true&&result.identical!==true)return {status:'unconfirmed'};
   queue.acknowledge(entry.token,{confirmed:true});
   return {status:'delivered',token:entry.token};
  }finally{busy=false;}
 },
 close(){closed=true;queue.close();cloud.close();}
 });
}
// Caller must hold a shared Web Lock across queue mutations and flush.
