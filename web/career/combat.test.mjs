import {build} from 'esbuild';
import assert from 'node:assert/strict';
const {outputFiles}=await build({stdin:{contents:"export * from './career/engine';export * from './career/progression';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false});
const {createRace,createOnlineRace,newSave,stepRace,findShoveTarget,shoveDirection,discFlight,FRONT_SHOVE_REACH,FRONT_SHOVE_WIDTH}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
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
assert.equal(shoveDirection(p,{...front,s:p.s}),0,'overlapping runner centres are valid front contact');
assert.equal(shoveDirection(p,{...front,s:p.s+2.65,lat:p.lat+1.12}),0,'front shove has tolerance for a lane transition');
assert.equal(shoveDirection(p,{...front,s:p.s+FRONT_SHOVE_REACH+.01}),undefined);
assert.equal(shoveDirection(p,{...front,s:p.s+2.65,lat:p.lat+FRONT_SHOVE_WIDTH+.01}),undefined);
assert.equal(shoveDirection(p,{...front,s:p.s+2.65,lat:p.lat+2.4}),undefined,'cannot shove into the next lane ahead');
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
// Test the actual single-player and two-player setup, including the gaps
// the previous 1.85m hit box incorrectly rejected.
for(const online of [false,true]){
 const r=online?createOnlineRace(people.slice(0,2),1):createRace(newSave(),1);
 r.countdown=0;r.obstacles=[];r.pickups=[];
 const [a,b]=r.runners;
 Object.assign(a,{s:10,speed:12,age:1});
 Object.assign(b,{s:12.7,lat:a.lat+1.1,lane:a.lane,speed:12,age:1,nextDecision:100});
 const shove=()=>stepRace(r,tick,online?[]:['push'],online?{0:['push']}:undefined);
 shove();
 assert.equal(a.anim.animState,'push');assert.equal(a.pushDir,0);
 assert.equal(b.impact.kind,'push');assert.equal(b.impact.forward,1);
 assert.equal(b.anim.animState,'fall');
 const serial=b.impactSerial;
 shove();assert.equal(b.impactSerial,serial,'cooldown cannot double-hit');
 for(let i=0;i<105;i++)stepRace(r,tick,[]);
 assert.equal(b.fall,0,'the target gets back up');
}
const approaching=setup(),[ap,ab]=approaching.runners;
for(const other of approaching.runners.slice(2))other.s=1;
Object.assign(ab,{s:ap.s+3.45,lat:ap.lat,lane:ap.lane,speed:10,maxSpeed:10});
Object.assign(ap,{speed:14,maxSpeed:14});
stepRace(approaching,tick,[],{0:['push']});
assert.equal(ap.anim.animState,'push','even a slightly early press plays the shove pose');
assert.equal(ab.fall,0,'not in physical reach yet');
assert.ok(ap.shoveWindow>0);
for(let i=0;i<18&&!ab.fall;i++)stepRace(approaching,tick,[]);
assert.equal(ab.impact.kind,'push','one tap lands once the target enters reach during the contact window');
const distant=setup(),[dp,db]=distant.runners;
Object.assign(db,{s:dp.s+5,lat:dp.lat,lane:dp.lane});
for(const other of distant.runners.slice(2))other.s=1;
stepRace(distant,tick,[],{0:['push']});
for(let i=0;i<25;i++)stepRace(distant,tick,[]);
assert.equal(db.fall,0);assert.equal(dp.shoveWindow,0);
assert.match(distant.humans[0].callout,/GET CLOSER/);
db.s=dp.s+2.4;stepRace(distant,tick,[]);
assert.equal(db.fall,0,'expired shove never becomes a delayed hit');
const cancelled=setup(),[cp,cb]=cancelled.runners;
for(const other of cancelled.runners.slice(2))other.s=1;
Object.assign(cb,{s:cp.s+3.5,lat:cp.lat,lane:cp.lane,speed:10,maxSpeed:10});
Object.assign(cp,{speed:14,maxSpeed:14});
stepRace(cancelled,tick,[],{0:['push','jump']});
assert.equal(cp.shoveWindow,0);
for(let i=0;i<25;i++)stepRace(cancelled,tick,[]);
assert.equal(cb.fall,0,'jumping cancels an unlanded shove');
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
console.log('PASS: solo/two-player front shove at 2.7m, overlap and lane-change tolerance, bounded contact window, no distant/expired/airborne hit, strength gating, cooldown, recovery and disc impacts.');
