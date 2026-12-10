import test from 'node:test';
import assert from 'node:assert/strict';
import {createOfflineQueue} from '../offline-queue.js';
const fixture=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};};
const item={collection:'materials',record:{id:'m1',title:'Aula'},token:'op1'};
test('pending records survive reopening and require explicit acknowledgement',()=>{const storage=fixture();const a=createOfflineQueue({uid:'A',storage});a.enqueue(item);a.close();const b=createOfflineQueue({uid:'A',storage});assert.deepEqual(b.list(),[item]);assert.throws(()=>b.acknowledge('op1'));assert.equal(b.acknowledge('op1',{confirmed:true}),true);assert.deepEqual(b.list(),[]);});
test('accounts isolated and closed adapters revoked',()=>{const storage=fixture();const a=createOfflineQueue({uid:'A',storage});a.enqueue(item);assert.deepEqual(createOfflineQueue({uid:'B',storage}).list(),[]);a.close();assert.throws(()=>a.list());assert.throws(()=>a.enqueue(item));});
test('duplicate token and failed storage preserve existing queue',()=>{const storage=fixture();const a=createOfflineQueue({uid:'A',storage});a.enqueue(item);assert.throws(()=>a.enqueue(item));storage.setItem=()=>{throw Error('quota');};assert.throws(()=>a.enqueue({...item,token:'op2'}));assert.deepEqual(a.list(),[item]);});
