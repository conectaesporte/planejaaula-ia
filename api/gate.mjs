import {generateAuthenticationOptions,generateRegistrationOptions,verifyAuthenticationResponse,verifyRegistrationResponse} from '@simplewebauthn/server';

const idle=10*60*1000;
export const active=(session,input)=>!!session&&session.id===input.sid&&session.owner===input.owner&&session.origin===input.origin&&session.until>Date.now();
const intent=({action,uid,version})=>JSON.stringify([action,uid,version]);
const fail={error:'LOCKED'};
export async function audit(tx,owner,action,target=''){
 const at=Date.now();
 const sequence=((await tx.get('sequence'))||0)+1;
 await tx.put('sequence',sequence);
 const name=n=>'log:'+String(n).padStart(16,'0');
 await tx.put(name(sequence),{at,owner,action,target});
 if(sequence>50)await tx.delete(name(sequence-50));
}
export async function authorize(db,input){
 const {owner,origin,action,proof}=input;
 const rpID=new URL(origin).hostname;
 const key=await db.get('passkey');
 const session=await db.get('session');
 if(action==='lock'){
   await db.transaction(async tx=>{
     if(active(await tx.get('session'),input)){
       await tx.delete('session');await tx.delete('pending');await audit(tx,owner,'lock');
     }
   });
   return {locked:true};
 }
 if(action==='list'||action==='audit'||action==='beta-list'){
   if(!active(session,input))return fail;
   return db.transaction(async tx=>{
     const current=await tx.get('session');
     if(!active(current,input))return fail;
     await tx.put('session',{...current,until:Date.now()+idle});
     return {ok:true};
   });
 }
 const opening=action==='open';
 if(!opening&&!active(session,input))return fail;
 if(!key&&(!opening||Date.now()-input.authTime*1000>300000))return {error:'RELOGIN'};
 if(key&&key.owner!==owner)return fail;
 if(!proof){
   const options=key?await generateAuthenticationOptions({rpID,allowCredentials:[{id:key.id}],userVerification:'required',timeout:60000}):
    await generateRegistrationOptions({rpID,rpName:'Rede Prof',userName:'Administração Rede Prof',userID:new TextEncoder().encode(owner),attestationType:'none',authenticatorSelection:{userVerification:'required',residentKey:'preferred'},timeout:60000});
   await db.put('pending',{owner,origin,challenge:options.challenge,intent:intent(input),until:Date.now()+90000,sid:input.sid,registration:!key});
   return {options,registration:!key};
 }
 const pending=await db.transaction(async tx=>{
   const p=await tx.get('pending');
   if(!p||p.until<=Date.now()||p.origin!==origin||p.owner!==owner||p.intent!==intent(input)||p.sid!==input.sid||p.registration!==!key)return null;
   await tx.delete('pending');
   return p;
 });
 if(!pending)return {error:'PROOF'};
 const params={response:proof,expectedChallenge:pending.challenge,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true};
 let credential;
 try{
   if(key){
     if(proof.id!==key.id)throw Error();
     const check=await verifyAuthenticationResponse({...params,credential:key});
     if(!check.verified)throw Error();
     credential={...key,counter:check.authenticationInfo.newCounter};
   }else{
     const check=await verifyRegistrationResponse(params);
     if(!check.verified||!check.registrationInfo)throw Error();
     credential={...check.registrationInfo.credential,owner};
   }
 }catch{return {error:'PROOF'}}
 return db.transaction(async tx=>{
   const saved=await tx.get('passkey');
   if(saved?.id!==key?.id||saved?.counter!==key?.counter)return fail;
   if(!opening&&!active(await tx.get('session'),input))return fail;
   await tx.put('passkey',credential);
   if(!opening)return {ok:true};
   const sid=crypto.randomUUID();
   await tx.put('session',{id:sid,owner,origin,until:Date.now()+idle});
   await audit(tx,owner,key?'open':'register');
   return {sid};
 });
}
