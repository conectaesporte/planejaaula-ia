import {classify} from './conflicts.js';
import {cloudConfigured,firebaseSdkVersion} from './config.js';
const allowed=new Set(['materials','questions','agenda','settings']);
export async function prepareCloudStorage({enabled=false,probeOnly=false}={}){
 if(!enabled||(!probeOnly&&!cloudConfigured()))throw Error('Sincronização desativada.');
 const base='https://www.gstatic.com/firebasejs/'+firebaseSdkVersion+'/';
 const [apps,authSdk,fs]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-firestore.js')]);
 const app=apps.getApps().find(a=>a.name==='planejaaula-beta-auth');
 if(!app)throw Error('Autenticação necessária.');
 const auth=authSdk.getAuth(app);
 await auth.authStateReady();
 const user=auth.currentUser;
 if(!user)throw Error('Conta necessária.');
 const uid=user.uid,db=fs.getFirestore(app);
 let active=true;
 function scope(collection){
  if(!active||auth.currentUser!==user||(!probeOnly&&!cloudConfigured()))throw Error('Sessão encerrada.');
  if(!allowed.has(collection))throw Error('Coleção inválida.');
  return fs.collection(db,'users',uid,collection);
 }
 function ref(collection,id){
  if(typeof id!=='string'||!id||id.includes('/')||id==='.'||id==='..'||new TextEncoder().encode(id).length>1500||/^__.*__$/.test(id))throw Error('Identificador inválido.');
  return fs.doc(scope(collection),id);
 }
 return Object.freeze({
  async readPage(collection,{after=null,limit=50}={}){
   if(probeOnly)throw Error('Consulta indisponível no teste.');
   if(!Number.isInteger(limit)||limit<1||limit>100)throw Error('Limite inválido.');
   const root=scope(collection);
   const constraints=[fs.orderBy(fs.documentId())];
   if(after!==null){ref(collection,after);constraints.push(fs.startAfter(after));}
   constraints.push(fs.limit(limit));
   const snap=await fs.getDocsFromServer(fs.query(root,...constraints));
   scope(collection);
   return {records:snap.docs.map(d=>({id:d.id,data:d.data()})),next:snap.size===limit?snap.docs.at(-1).id:null};
  },
  async createIfAbsent(collection,record,{confirmed=false}={}){
   if(confirmed!==true)throw Error('Confirmação necessária.');
   if(probeOnly&&(collection!=='materials'||JSON.stringify(record)!==JSON.stringify({id:'beta-connectivity-probe-v1',html:'<p>Teste fictício de conexão</p>',dados:{modo:'plano',conteudo:'Teste fictício'}})))throw Error('Somente documento fictício permitido.');
   const target=ref(collection,record?.id);
   const payload=JSON.parse(JSON.stringify(record));
   if(new TextEncoder().encode(JSON.stringify(payload)).length>700000)throw Error('Registro excede limite preventivo.');
   const result=await fs.runTransaction(db,async tx=>{
    scope(collection);
    const existing=await tx.get(target);
    scope(collection);
    if(existing.exists()){
     const stored=existing.data();
     if(stored.schemaVersion===1&&stored.data?.id===payload.id&&classify(payload,stored.data)==='identical')return {created:false,identical:true,conflict:false};
     return {created:false,conflict:true};
    }
    tx.set(target,{schemaVersion:1,data:payload,updatedAt:fs.serverTimestamp()});
    return {created:true,conflict:false};
   });
   scope(collection);
   return result;
  },
  close(){active=false;}
 });
}
