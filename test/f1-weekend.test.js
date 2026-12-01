import test from 'node:test';
import assert from 'node:assert/strict';
import { weatherSummary, raceStatistics } from '../public/js/f1-weekend.js';

test('weather uses the maximum probability in overlapping hourly intervals',()=>{
  const h={time:[0,3600,7200,10800],temperature_2m:[20,21,22,23],precipitation_probability:[0,20,50,10]};
  const result=weatherSummary(h,'1970-01-01T00:30:00Z',1);
  assert.equal(result.temperature,20);
  assert.equal(result.rain,50);
  assert.equal(weatherSummary(h,'1970-01-01T03:30:00Z',1),null);
  assert.equal(weatherSummary(h,'1970-01-01T02:30:00Z',2).rain,null);
});
test('missing rain probabilities do not become zero',()=>{
  const h={time:[0,3600,7200],precipitation_probability:[0,null,0]};
  assert.equal(weatherSummary(h,'1970-01-01T00:00:00Z',2).rain,null);
});
test('race statistics use actual qualifying and classified results',()=>{
  const race={results:[
    {driverId:'a',name:'A',position:1,positionText:'1'},
    {driverId:'b',name:'B',position:2,positionText:'2'},
    {driverId:'c',name:'C',position:3,positionText:'R'}
  ],qualifyingSessions:{Qualifying:{results:[
    {driverId:'b',name:'B',position:1,q3:90},
    {driverId:'a',name:'A',position:2,q3:90.2},
    {driverId:'c',name:'C',position:5,q3:91}
  ]}}};
  const s=raceStatistics(race);
  assert.equal(s.winner.name,'A');
  assert.equal(s.pole.name,'B');
  assert.ok(Math.abs(s.poleGap-0.2)<1e-8);
  assert.equal(s.classified,2);
  assert.deepEqual(s.movers,[{name:'A',gain:1}]);
});
test('empty weekend has no fabricated statistics',()=>{
  const s=raceStatistics({});
  assert.equal(s.winner,undefined);
  assert.equal(s.poleGap,null);
  assert.equal(s.classified,null);
  assert.deepEqual(s.movers,[]);
});
