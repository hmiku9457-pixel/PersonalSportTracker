import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreWeekend } from '../public/js/f1-predictions.js';

const race = {
  results: ['a','b','c','d','e','f','g'].map((driverId,i)=>({driverId,position:i+1})),
  sprintDate:'2026-03-14',
  sprintResults:[{driverId:'b',position:1}],
  qualifyingSessions:{
    Qualifying:{results:[{driverId:'a',position:1}]},
    'Sprint-Qualifying':{results:[{driverId:'c',position:1}]}
  }
};
test('exact positions, sprint and manual picks',()=>{
  const {out}=scoreWeekend(race,{picks:{Matt:{p1:'a',p2:'c',pole:'a',sprintPole:'c',sprintWinner:'b',crazy:'x',surprise:'y'}},verdicts:{Matt:{crazy:false,surprise:true}},weights:{Matt:{surprise:2}}});
  assert.equal(out.Matt.total,6);
  assert.equal(out.Matt.cells.p2.points,0);
  assert.equal(out.Matt.cells.crazy.points,0);
});
test('P-WAT exact and nearest',()=>{
  const picks={Matt:{pwat:'e'},Tommy:{pwat:'g'}};
  assert.equal(scoreWeekend(race,{target:5,picks}).out.Matt.total,2);
  assert.equal(scoreWeekend(race,{target:4,picks}).out.Matt.total,1);
  assert.equal(scoreWeekend(race,{target:4,picks}).out.Tommy.total,0);
  assert.equal(scoreWeekend(race,{target:5,picks:{Matt:{pwat:'e'}}}).out.Matt.total,2);
});
test('P-WAT tie remains pending unless corrected',()=>{
  const picks={Matt:{pwat:'e'},Tommy:{pwat:'g'}};
  assert.equal(scoreWeekend(race,{target:6,picks}).out.Matt.cells.pwat.points,null);
  assert.equal(scoreWeekend(race,{target:6,picks,overrides:{Matt:{pwat:0.5}}}).out.Matt.total,0.5);
});
test('missing official results are pending, not wrong',()=>{
  const {out}=scoreWeekend({},{picks:{Matt:{p1:'a',pole:'a',patreon:'x'}}});
  assert.equal(out.Matt.pending,3);
  assert.equal(out.Matt.total,0);
  assert.equal(out.Tommy.entered,0);
});
