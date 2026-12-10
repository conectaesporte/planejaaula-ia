export function abrirBanco(nome='planejaaula-questoes-v1'){return new Promise((resolve,reject)=>{const r=indexedDB.open(nome,1);r.onupgradeneeded=()=>{const s=r.result.createObjectStore('questoes',{keyPath:'id'});for(const k of ['disciplina','tipo','dificuldade','serie'])s.createIndex(k,k)};r.onerror=()=>reject(r.error);r.onblocked=()=>reject(new Error('Feche outras abas do banco.'));r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();resolve(r.result)}})}
export function operar(db,modo,fn){return new Promise((resolve,reject)=>{const tx=db.transaction('questoes',modo);let r;try{r=fn(tx.objectStore('questoes'))}catch(e){tx.abort();reject(e);return}tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Operação cancelada'))})}
export const listar=db=>operar(db,'readonly',s=>s.getAll());
export const salvar=(db,q)=>operar(db,'readwrite',s=>s.put(q));
export const excluir=(db,id)=>operar(db,'readwrite',s=>s.delete(id));
export function salvarLote(db,qs){return new Promise((resolve,reject)=>{const tx=db.transaction('questoes','readwrite'),store=tx.objectStore('questoes');let count=0;const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();const key=q=>JSON.stringify([norm(q.disciplina),norm(q.enunciado)]);tx.oncomplete=()=>resolve(count);tx.onabort=()=>reject(tx.error||Error('Importação cancelada'));const req=store.getAll();req.onsuccess=()=>{try{const seen=new Set(req.result.map(key));for(const q of qs){const k=key(q);if(seen.has(k))continue;store.add(q);seen.add(k);count++}}catch(e){tx.abort();reject(e)}}})}
export function adicionarQuestoesAusentes(db,questoes){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('questoes','readwrite'),store=tx.objectStore('questoes');
  let adicionadas=0;
  tx.oncomplete=()=>resolve(adicionadas);
  tx.onabort=()=>reject(tx.error||Error('Não foi possível restaurar as questões.'));
  const request=store.getAllKeys();
  request.onsuccess=()=>{
   const ids=new Set(request.result.map(String));
   for(const questao of questoes){
    if(ids.has(String(questao.id)))continue;
    store.add(questao);ids.add(String(questao.id));adicionadas++;
   }
  };
 });
}
