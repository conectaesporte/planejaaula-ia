import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccountStorage} from '../account-storage.js';
import {prepareLegacyImport} from '../legacy-import.js';
const key='planejaaula-teste212-biblioteca-v1';
function setup(){
 const map=new Map();
 const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v))};
 const a=createAccountStorage({uid:'A',storage}),b=createAccountStorage({uid:'B',storage});
 return {storage,a,b};
}
test('account namespaces isolate all four collections',()=>{
 const {a,b}=setup();
 for(const c of ['materials','questions','agenda','settings']){
 a.put(c,{id:'1',value:'A'});b.put(c,{id:'1',value:'B'});
 assert.equal(a.list(c)[0].value,'A');assert.equal(b.list(c)[0].value,'B');
 a.remove(c,'1');assert.equal(b.list(c).length,1);
 }
});
test('invalid UID and collection rejected',()=>{
 const {a,storage}=setup();
 assert.throws(()=>createAccountStorage({uid:'',storage}));
 assert.throws(()=>a.list('public'));
});
test('closed account cannot read or write',()=>{
 const {a}=setup();a.close();
 assert.throws(()=>a.list('materials'));assert.throws(()=>a.put('materials',{id:'1'}));
 assert.throws(()=>a.remove('materials','1'));
});
test('confirmation required and originals preserved',()=>{
 const {a,b,storage}=setup();const raw=JSON.stringify([{id:1,title:'Original'}]);storage.setItem(key,raw);
 const plan=prepareLegacyImport({account:a,storage});
 assert.equal(plan.preview[0].eligible,1);assert.throws(()=>plan.commit());
 assert.equal(a.list('materials').length,0);
 assert.equal(plan.commit({confirmed:true}).imported,1);
 assert.equal(storage.getItem(key),raw);assert.equal(b.list('materials').length,0);
 assert.throws(()=>plan.commit({confirmed:true}));
});
test('duplicates do not overwrite existing data',()=>{
 const {a,storage}=setup();a.put('materials',{id:'1',title:'Existing'});
 storage.setItem(key,JSON.stringify([{id:1,title:'Old'},{id:2},{id:2},{}]));
 const plan=prepareLegacyImport({account:a,storage});
 assert.equal(plan.preview[0].duplicate,2);assert.equal(plan.preview[0].invalid,1);
 assert.equal(plan.commit({confirmed:true}).imported,1);
 assert.equal(a.list('materials')[0].title,'Existing');
});
test('changed source invalidates preview',()=>{
 const {a,storage}=setup();storage.setItem(key,'[]');
 const plan=prepareLegacyImport({account:a,storage});storage.setItem(key,'[{"id":"new"}]');
 assert.throws(()=>plan.commit({confirmed:true}));assert.equal(a.list('materials').length,0);
});
test('corrupt source rejected without mutation',()=>{
 const {a,storage}=setup();storage.setItem(key,'{broken');
 assert.throws(()=>prepareLegacyImport({account:a,storage}));
 assert.equal(storage.getItem(key),'{broken');assert.equal(a.list('materials').length,0);
});
test('destination quota failure preserves source and supports retry',()=>{
 const {a,storage}=setup();const raw='[{"id":"1"},{"id":"2"}]';storage.setItem(key,raw);
 const original=storage.setItem;let writes=0;
 storage.setItem=(k,v)=>{if(++writes===2)throw Error('quota');original(k,v);};
 const result=prepareLegacyImport({account:a,storage}).commit({confirmed:true});
 assert.equal(result.complete,false);assert.equal(result.imported,1);assert.equal(storage.getItem(key),raw);
 storage.setItem=original;
 assert.equal(prepareLegacyImport({account:a,storage}).commit({confirmed:true}).imported,1);
 assert.equal(a.list('materials').length,2);
});
