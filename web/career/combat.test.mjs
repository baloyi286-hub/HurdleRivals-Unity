import {build} from 'esbuild';
import assert from 'node:assert/strict';
const {outputFiles}=await build({stdin:{contents:"export * from './career/engine';export * from './career/progression';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false});
const {createRace,createOnlineRace,newSave,stepRace,findShoveTarget,shoveDirection,discFlight}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const people=['john','mary','kai','nova'].map(athlete=>({athlete,name:athlete}));
const tick=1/60;
function setup(online=true){
 const r=online?createOnlineRace(people,3):createRace(newSave(),3);
 r.countdown=0;r.obstacles=[];r.pickups=[];
 for(const runner of r.runners){runner.s=12;runner.speed=runner.maxSpeed=12;runner.age=1;runner.strength=3;runner.nextDecision=100;}
 return r;
}
const race=setup(),[p,front,side,behind]=race.runners;
Object.assign(front,{s:p.s+1.3,lat:p.lat,lane:p.lane});
Object.assign(side,{s:p.s+.1,lat:p.lat+2.4,lane:p.lane+1});
Object.assign(behind,{s:p.s-1.2,lat:p.lat,lane:p.lane});
assert.equal(findShoveTarget(race.runners,p),front);
assert.equal(shoveDirection(p,front),0);
assert.equal(shoveDirection(p,behind),undefined);
assert.equal(shoveDirection(p,{...front,s:p.s+2.1}),undefined);
assert.equal(shoveDirection(p,{...front,y:1.2}),undefined);
stepRace(race,tick,[],{0:['push']});
assert.equal(p.anim.animState,'push');assert.equal(p.anim.pushDir,0);
assert.equal(front.anim.animState,'fall');assert.equal(front.impact.side,0);assert.equal(front.impact.forward,1);
assert.equal(side.fall,0);assert.equal(behind.fall,0);
const initial=front.s;let gotUp=false;
for(let i=0;i<120;i++){stepRace(race,tick,[]);if(front.anim.animState==='getup')gotUp=true;}
assert.ok(front.s>initial&&gotUp);assert.equal(front.fall,0);
const weak=setup(),[w,strong]=weak.runners;strong.s=w.s+1;strong.lat=w.lat;strong.lane=w.lane;strong.strength=5;
stepRace(weak,tick,[],{0:['push']});assert.equal(strong.fall,0);assert.match(weak.humans[0].callout,/TOO STRONG/);
for(const online of [false,true]){
 const r=setup(online),[a,b]=r.runners;for(const other of r.runners.slice(2))other.s=1;
 Object.assign(b,{s:a.s+14,lat:a.lat+2.4,lane:a.lane+1});
 const res=online?r.humans[0]:r;res.balls=1;
 const fire=()=>stepRace(r,tick,online?[]:['throw'],online?{0:['throw']}:undefined);
 fire();assert.equal(res.balls,0);assert.equal(r.shots.length,1);
 const shot=r.shots[0],start=discFlight(shot,b,0),mid=discFlight(shot,b,shot.duration/2),end=discFlight(shot,b,shot.duration);
 assert.equal(start.s,shot.fromS);assert.equal(start.lat,shot.fromLat);assert.ok(mid.y>start.y&&mid.y>end.y);
 assert.equal(end.s,b.s);assert.equal(end.lat,b.lat);assert.ok(mid.spin>6);assert.ok(end.spin>mid.spin);
 assert.equal(b.fall,0,'no impact before the disc reaches the target');
 // Move the target while the disc is in flight. Impact still follows the
 // selected athlete, not its original lane or a different runner.
 b.lane=(b.lane+1)%4;
 while(r.shots.length){if(shot.age+tick<shot.duration)assert.equal(b.fall,0);stepRace(r,tick,[]);}
 assert.equal(b.impact.kind,'ball');assert.equal(b.impact.forward,1);assert.ok(b.fall>1);
 stepRace(r,tick,[]);assert.equal(b.anim.animState,'fall');
 for(let i=0;i<120;i++)stepRace(r,tick,[]);assert.equal(b.fall,0);
}
console.log('PASS: front-first two-handed push direction, range and elevation restrictions, strength gating, forward fall/recovery, spinning disc flight to moving target and knockdown in solo and online simulation.');
