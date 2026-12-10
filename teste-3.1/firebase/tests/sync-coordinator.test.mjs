import test from 'node:test';
import assert from 'node:assert/strict';
import {createOfflineQueue} from '../offline-queue.js';
import {createUsageBudget} from '../usage-budget.js';
import {createSyncCoordinator} from '../sync-coordinator.js';
function setup(createIfAbsent,writeLimit=20){const m=new Map(),storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};const queue=createOfflineQueue({uid:'A',storage});queue.enqueue({collection:'materials',record:{id:'m1'},token:'op1'});const cloud={createIfAbsent,close(){}};const budget=createUsageBudget({writeLimit});return {queue,sync:createSyncCoordinator({queue,cloud,budget})};}
test('confirmed delivery removes pending entry',async()=>{const {queue,sync}=setup(async()=>({created:true}));await assert.rejects(sync.flushOne());assert.equal((await sync.flushOne({confirmed:true})).status,'delivered');assert.deepEqual(queue.list(),[]);});
test('conflict preserves queue',async()=>{const {queue,sync}=setup(async()=>({created:false,conflict:true}));assert.equal((await sync.flushOne({confirmed:true})).status,'conflict');assert.equal(queue.list().length,1);});
test('network failure preserves queue',async()=>{const {queue,sync}=setup(async()=>{throw Error('offline')});await assert.rejects(sync.flushOne({confirmed:true}));assert.equal(queue.list().length,1);});
test('budget prevents network call',async()=>{const {queue,sync}=setup(async()=>{assert.fail('network called')},0);assert.equal((await sync.flushOne({confirmed:true})).status,'limited');assert.equal(queue.list().length,1);});
