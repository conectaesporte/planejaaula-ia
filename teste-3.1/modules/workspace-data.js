// Namespace local por identidade confirmada pelo adaptador de autenticação.
// O armazenamento do navegador não é uma barreira contra scripts ou acesso físico.
(function(root){
 'use strict';
 const keys=Object.freeze({
  'planejaaula-teste212-biblioteca-v1':'materials',
  'planejaaula-teste212-agenda-v1':'agenda',
  'planejaaula-teste212-turmas-v1':'turmas',
  'planejaaula-teste212-documento-v1':'documento',
  'planejaaula-teste212-perfil-v1':'perfil',
  'planejaaula-teste212-tema-v1':'tema',
  'planejaaula-teste212-visao-v1':'visao',
  'planejaaula-teste212-temas-favoritos':'favoritos',
  'planejaaula-teste212-temas-intensidade':'intensidade',
  'planejaaula-teste212-temas-animacao':'animacao',
  'redeprof-discover-favorites':'discoverFavorites',
  'redeprof-discover-interests':'discoverInterests',
  'redeprof:pipa:voz-consentimento-v1':'vozConsentimento'
 });
 const known=Object.values(keys), listFields=['materials','agenda'];
 const scope=uid=>uid==null?'visitante':typeof uid==='string'&&uid.trim()&&uid.length<=128?'conta:'+encodeURIComponent(uid):(()=>{throw Error('Conta inválida')})();
 const prefix=s=>s==='visitante'?'planejaaula-workspace-v1:visitante:':'planejaaula-account-v1:'+s.slice(6)+':';
 function create(storage,uid=null){
  const id=scope(uid),base=prefix(id);
  function settingRecords(){const raw=storage.getItem(base+'settings');if(raw===null)return [];const records=JSON.parse(raw);if(!Array.isArray(records)||records.some(r=>!r||typeof r.id!=='string'))throw Error('Preferências inválidas; originais preservados');return records;}
  function field(key){const f=keys[key];if(!f)throw Error('Chave não reconhecida');return f;}
  return Object.freeze({
   scope:id,uid,db:'planejaaula-questoes-v2:'+id,
   get(key){const f=field(key);if(listFields.includes(f))return storage.getItem(base+f);const rec=settingRecords().find(x=>x.id===f);return typeof rec?.value==='string'?rec.value:null;},
   set(key,value){const f=field(key);if(typeof value!=='string')throw Error('Valor inválido');if(listFields.includes(f)){const rows=JSON.parse(value);if(!Array.isArray(rows)||rows.some(r=>!r||typeof r.id!=='string'))throw Error('Registros inválidos');storage.setItem(base+f,value);return;}
    const records=settingRecords(),next=records.filter(r=>r.id!==f);next.push({id:f,value});storage.setItem(base+'settings',JSON.stringify(next));},
   // No legacy fallback, even on first use or corrupted scoped data.
   list(key){const raw=this.get(key);if(raw===null)return [];const rows=JSON.parse(raw);if(!Array.isArray(rows)||rows.some(r=>!r||typeof r.id!=='string'))throw Error('Registros inválidos');return rows;}
  });
 }
 function legacySummary(storage){return Object.entries(keys).map(([key,field])=>{const raw=storage.getItem(key);if(raw===null)return null;let count=1;try{if(['materials','agenda','turmas'].includes(field)){const rows=JSON.parse(raw);if(!Array.isArray(rows))throw Error();count=rows.length;}}catch{count=-1;}return {key,field,raw,count};}).filter(Boolean);}
 function mergeRows(existing,source){
  if(!Array.isArray(existing)||!Array.isArray(source))throw Error('Coleção inválida');
  const seen=new Map(existing.map(x=>[x.id,x])),next=[...existing];let copied=0,identical=0,conflicts=0;
  const canonical=x=>{if(Array.isArray(x))return x.map(canonical);if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));return x;};
  for(const row of source){if(!row||typeof row.id!=='string'||!row.id.trim())throw Error('Registro inválido');
   const previous=seen.get(row.id);if(previous){if(JSON.stringify(canonical(previous))===JSON.stringify(canonical(row)))identical++;else conflicts++;continue;}next.push(row);seen.set(row.id,row);copied++;}
  return {next,copied,identical,conflicts};
 }
 const api=Object.freeze({keys,create,scope,legacySummary,mergeRows});
 if(typeof module==='object'&&module.exports)module.exports=api;else{
  let current=create(root.localStorage),epoch=0;
  root.RedeProfDados=Object.freeze({...api,current:()=>current,epoch:()=>epoch,
   select(uid){const next=create(root.localStorage,uid);if(next.scope!==current.scope){current=next;epoch++;}document.documentElement.dataset.bqDb=current.db;return current;},
   get:key=>current.get(key),set:(key,value)=>current.set(key,value)});
  document.documentElement.dataset.bqDb=current.db;
 }
})(typeof globalThis!=='undefined'?globalThis:this);
