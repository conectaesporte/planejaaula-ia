import test from 'node:test';
import assert from 'node:assert/strict';
import {createUsageBudget} from '../usage-budget.js';
test('budget blocks excess and does not charge denied requests',()=>{const b=createUsageBudget({readLimit:3,writeLimit:1});assert.equal(b.reserve({key:'a',reads:3,writes:1}).allowed,true);assert.equal(b.reserve({key:'b',reads:1}).reason,'budget');assert.equal(b.reserve({key:'c',writes:1}).reason,'budget');assert.equal(b.snapshot().reads,3);});
test('cooldown blocks duplicate request until interval expires',()=>{let t=0;const b=createUsageBudget({now:()=>t,cooldownMs:10});assert.equal(b.reserve({key:'a',reads:1}).allowed,true);assert.equal(b.reserve({key:'a',reads:1}).reason,'cooldown');t=10;assert.equal(b.reserve({key:'a',reads:1}).allowed,true);});
test('invalid estimates rejected',()=>{const b=createUsageBudget();for(const reads of [-1,0.5,Infinity,NaN])assert.throws(()=>b.reserve({key:'a',reads}));assert.throws(()=>b.reserve({key:'a'}));assert.equal(b.snapshot().reads,0);});
