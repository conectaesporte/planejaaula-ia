// Local queue only: no automatic network operations.
export function createOfflineQueue({uid,storage=globalThis.localStorage}={}){
 if(typeof uid!=='string'||!uid.trim()||uid.length>128)throw Error('Conta inválida');
 const key='planejaaula-pending-v1:'+encodeURIComponent(uid);
 let closed=false;
 const guard=()=>{if(closed)throw Error('Sessão encerrada');};
 const read=()=>{guard();const rows=JSON.parse(storage.getItem(key)??'[]');if(!Array.isArray(rows)||rows.some(r=>!r||typeof r.token!=='string'))throw Error('Fila inválida');return rows;};
 const save=rows=>{guard();storage.setItem(key,JSON.stringify(rows));};
 return Object.freeze({
  list:read,
  enqueue({collection,record,token}={}){
   if(!['materials','questions','agenda','settings'].includes(collection)||!record||typeof record.id!=='string'||!record.id.trim()||record.id.includes('/')||typeof token!=='string'||!token.trim())throw Error('Operação inválida');
   const rows=read();if(rows.some(r=>r.token===token))throw Error('Identificador repetido');
   const entry=JSON.parse(JSON.stringify({collection,record,token}));rows.push(entry);save(rows);return entry;
  },
  acknowledge(token,{confirmed=false}={}){
   if(confirmed!==true)throw Error('Confirmação de entrega necessária');
   const rows=read();if(!rows.some(r=>r.token===token))return false;save(rows.filter(r=>r.token!==token));return true;
  },
  close(){closed=true;}
 });
}
// Call mutations under a shared Web Lock when integrating across tabs.
