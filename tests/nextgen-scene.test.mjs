import {test} from 'node:test';import assert from 'node:assert/strict';import {sceneBudget} from '../assets/nextgen/scene.mjs';
test('reduced motion disables animation and caps resolution',()=>assert.deepEqual(sceneBudget('high',true,3),{scale:1,animate:false,fps:12}));
test('medium limits frame rate and density',()=>assert.deepEqual(sceneBudget('medium',false,3),{scale:1.5,animate:true,fps:8}));
test('high is capped at 12 fps (V60.1 battery cap)',()=>assert.equal(sceneBudget('high',false,2).fps,12));
test('high caps density',()=>assert.equal(sceneBudget('high',false,4).scale,2));
