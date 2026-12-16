import {test} from 'node:test';import assert from 'node:assert/strict';import {sceneBudget} from '../assets/nextgen/scene.mjs';
test('reduced motion disables animation and caps resolution',()=>assert.deepEqual(sceneBudget('high',true,3),{scale:1,animate:false,fps:60}));
test('medium limits frame rate and density',()=>assert.deepEqual(sceneBudget('medium',false,3),{scale:1.5,animate:true,fps:30}));
test('high caps density',()=>assert.equal(sceneBudget('high',false,4).scale,2));
