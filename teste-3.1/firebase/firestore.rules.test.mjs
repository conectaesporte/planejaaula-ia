import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDoc,getDocs,collection,query,limit,serverTimestamp,deleteDoc} from 'firebase/firestore';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
test('create-only account isolation',async()=>{
 const env=await initializeTestEnvironment({projectId:'demo-planejaaula',firestore:{host:'127.0.0.1',port:8080,rules:readFileSync(new URL('./firestore.rules',import.meta.url),'utf8')}});
 try{
 const alice=env.authenticatedContext('alice').firestore(),bob=env.authenticatedContext('bob').firestore(),guest=env.unauthenticatedContext().firestore();
 const path='users/alice/materials/m1';
 const record=()=>({schemaVersion:1,data:{id:'m1',html:'<p>Aula</p>',dados:{}},updatedAt:serverTimestamp()});
 await assertSucceeds(setDoc(doc(alice,path),record()));
 await assertSucceeds(getDoc(doc(alice,path)));
 await assertFails(getDoc(doc(bob,path)));
 await assertFails(getDoc(doc(guest,path)));
 await assertFails(setDoc(doc(bob,path),record()));
 await assertFails(setDoc(doc(alice,path),record()));
 await assertFails(deleteDoc(doc(alice,path)));
 await assertSucceeds(getDocs(query(collection(alice,'users/alice/materials'),limit(20))));
 await assertFails(getDocs(collection(alice,'users/alice/materials')));
 await assertFails(getDocs(query(collection(alice,'users/alice/materials'),limit(101))));
 await assertFails(getDocs(query(collection(bob,'users/alice/materials'),limit(20))));
 await assertFails(setDoc(doc(alice,'users/alice/materials/m2'),record()));
 await assertFails(setDoc(doc(alice,'users/alice/materials/m2'),{...record(),data:{id:'m2'}}));
 await assertFails(setDoc(doc(alice,'users/alice/unknown/m1'),record()));
 }finally{await env.cleanup();}
});
