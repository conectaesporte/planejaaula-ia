import {abrirBanco,listar} from '../modules/questoes-db.js';
const settings = {
  turmas:'planejaaula-teste212-turmas-v1',
  documento:'planejaaula-teste212-documento-v1',
  perfil:'planejaaula-teste212-perfil-v1',
  tema:'planejaaula-teste212-tema-v1',
  visao:'planejaaula-teste212-visao-v1',
  favoritos:'planejaaula-teste212-temas-favoritos',
  intensidade:'planejaaula-teste212-temas-intensidade',
  animacao:'planejaaula-teste212-temas-animacao'
};
async function snapshot(storage){
  const db=await abrirBanco();
  let questions;
  try{questions=await listar(db);}finally{db.close();}
  return {questions,settings:Object.entries(settings).flatMap(([id,key])=>{
    const value=storage.getItem(key);
    return value===null?[]:[{id,value}];
  })};
}
export async function prepareExtraImport({account,storage=globalThis.localStorage}={}){
  if(!account)throw new Error('Conta necessária.');
  const source=await snapshot(storage);
  const plans=Object.entries(source).map(([collection,records])=>{
    const seen=new Set(account.list(collection).map(r=>r.id));
    const pending=[];let duplicate=0,invalid=0;
    for(const record of records){
      if(!record||typeof record.id!=='string'||!record.id.trim()){invalid++;continue;}
      if(seen.has(record.id)){duplicate++;continue;}
      seen.add(record.id);pending.push(record);
    }
    return {collection,pending,duplicate,invalid};
  });
  let consumed=false;
  return Object.freeze({
    preview:Object.freeze(plans.map(p=>Object.freeze({collection:p.collection,eligible:p.pending.length,duplicate:p.duplicate,invalid:p.invalid}))),
    async commit({confirmed=false}={}){
      if(confirmed!==true||consumed)throw new Error('Confirmação ou nova preparação necessária.');
      consumed=true;
      if(JSON.stringify(await snapshot(storage))!==JSON.stringify(source))throw new Error('Origem alterada; prepare novamente.');
      const result={imported:0,duplicate:0,complete:true};
      try{
        for(const p of plans)for(const record of p.pending){
          if(account.list(p.collection).some(r=>r.id===record.id)){result.duplicate++;continue;}
          account.put(p.collection,record);result.imported++;
        }
      }catch(e){result.complete=false;result.error='Importação interrompida. Originais preservados.';}
      return result;
    }
  });
}
