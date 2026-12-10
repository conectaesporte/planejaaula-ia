// Local-only experimental import. No deletion, cloud writes or automatic migration.
const sources = Object.freeze({
  materials:'planejaaula-teste212-biblioteca-v1',
  agenda:'planejaaula-teste212-agenda-v1'
});
export function prepareLegacyImport({account, storage=globalThis.localStorage}={}) {
  if (!account) throw new Error('Conta necessária.');
  const plans = Object.entries(sources).map(([collection,key])=>{
    const raw=storage.getItem(key);
    const records=raw===null?[]:JSON.parse(raw);
    if(!Array.isArray(records)) throw new Error('Origem inválida: '+collection);
    const existing=new Set(account.list(collection).map(r=>r.id));
    const pending=[], skipped={duplicate:0,invalid:0};
    for(const record of records){
      if(!record || typeof record!=='object' || !['string','number'].includes(typeof record.id) || !String(record.id).trim()){skipped.invalid++;continue;}
      const id=String(record.id);
      if(existing.has(id)){skipped.duplicate++;continue;}
      existing.add(id);
      pending.push({...record,id});
    }
    return {collection,key,raw,pending,skipped};
  });
  let consumed=false;
  return Object.freeze({
    preview: Object.freeze(plans.map(p=>Object.freeze({collection:p.collection,eligible:p.pending.length,...p.skipped}))),
    commit({confirmed=false}={}){
      if(confirmed!==true) throw new Error('Confirmação explícita necessária.');
      if(consumed) throw new Error('Prepare uma nova importação.');
      for(const p of plans) if(storage.getItem(p.key)!==p.raw) throw new Error('Origem alterada; prepare uma nova importação.');
      consumed=true;
      const result={imported:0,duplicate:0,complete:true};
      try{
        for(const p of plans){
          for(const record of p.pending){
            if(account.list(p.collection).some(r=>r.id===record.id)){result.duplicate++;continue;}
            account.put(p.collection,record);
            result.imported++;
          }
        }
      }catch(e){result.complete=false;result.error='Importação interrompida. Originais preservados. Prepare novamente para continuar.';}
      return result;
    }
  });
}
