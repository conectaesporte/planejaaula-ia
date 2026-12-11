// Experimental adapter: no automatic network activity or activation.
export function createDiscoverySync({uid,auth,db,sdk}){
 if(!uid||!auth||!db||!sdk)throw Error('Dependências necessárias');
 const ref=sdk.doc(db,'users',uid,'discovery','preferences');
 let closed=false,busy=false,lastRead=0,lastWrite=0;
 const check=()=>{if(closed||auth.currentUser?.uid!==uid)throw Error('Sessão encerrada');};
 const clean=value=>{
  if(!value||!Array.isArray(value.favorites)||!Array.isArray(value.interests))throw Error('Preferências inválidas');
  const favorites=[...new Set(value.favorites)];
  const interests=[...new Set(value.interests)];
  if(favorites.length>100||favorites.some(x=>typeof x!=='string'||!x||x.length>200)||interests.some(x=>!['cursos','vagas','concursos','noticias','dicas'].includes(x))||!['','Ceará','Brasil','On-line'].includes(value.region))throw Error('Preferências inválidas');
  return {schemaVersion:1,favorites,interests,region:value.region};
 };
 const revision=s=>s.exists()?JSON.stringify([s.data().updatedAt?.seconds,s.data().updatedAt?.nanoseconds]):null;
 return Object.freeze({
  async read({confirmed=false}={}){
   check();if(!confirmed||busy||Date.now()-lastRead<10000)throw Error('Consulta não autorizada ou muito frequente');
   busy=true;lastRead=Date.now();
   try{const s=await sdk.getDocFromServer(ref);check();return {data:s.exists()?clean(s.data()):null,revision:revision(s)};}finally{busy=false;}
  },
  async save(value,{confirmed=false,expectedRevision}={}){
   check();if(!confirmed||busy||expectedRevision===undefined||Date.now()-lastWrite<30000)throw Error('Gravação não autorizada ou muito frequente');
   const data=clean(value);busy=true;lastWrite=Date.now();
   try{return await sdk.runTransaction(db,async tx=>{
    check();const s=await tx.get(ref);check();
    if(revision(s)!==expectedRevision)return {status:'conflict'};
    tx.set(ref,{...data,updatedAt:sdk.serverTimestamp()});return {status:'saved'};
   },{maxAttempts:2});}finally{busy=false;}
  },
  close(){closed=true;}
 });
}
