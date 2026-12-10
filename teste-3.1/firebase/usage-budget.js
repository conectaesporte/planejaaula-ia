// Local guard only. Not a project-wide quota meter or security boundary.
export function createUsageBudget({readLimit=100,writeLimit=20,cooldownMs=15000,now=()=>Date.now()}={}){
 for(const n of [readLimit,writeLimit,cooldownMs])if(!Number.isSafeInteger(n)||n<0)throw Error('Limite inválido');
 let reads=0,writes=0,last=new Map();
 return Object.freeze({
  reserve({key,reads:read=0,writes:write=0}={}){
   if(typeof key!=='string'||!key.trim()||![read,write].every(n=>Number.isSafeInteger(n)&&n>=0)||read+write===0)throw Error('Operação inválida');
   const time=now();if(!Number.isFinite(time))throw Error('Relógio inválido');
   if(last.has(key)&&time-last.get(key)<cooldownMs)return {allowed:false,reason:'cooldown'};
   if(read>readLimit-reads||write>writeLimit-writes)return {allowed:false,reason:'budget'};
   reads+=read;writes+=write;last.set(key,time);
   return {allowed:true};
  },
  snapshot(){return {reads,writes,readLimit,writeLimit,remainingReads:readLimit-reads,remainingWrites:writeLimit-writes};}
 });
}
