// Deterministic simulation and regression tests for impacts and recovery.
import {build} from 'esbuild';
import assert from 'node:assert/strict';
const res=await build({stdin:{contents:"export * from './career/engine';export * from './career/progression';export * from './career/racePhysics';export * from './career/onlinePrediction';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false});
const {newSave,createRace,createOnlineRace,stepRace,stepHurdle,newHurdleBody,OnlinePrediction}=await import('data:text/javascript;base64,'+Buffer.from(res.outputFiles[0].text).toString('base64'));
const tick=1/60,setup=()=>{const r=createRace(newSave(),1);r.countdown=0;r.runners=r.runners.slice(0,1);r.pickups=[];const p=r.runners[0];p.speed=p.maxSpeed;p.age=1;r.obstacles=[{id:1,s:4,lane:p.lane,kind:'hurdle'}];return r;};
const miss=setup(),states=new Set();let body;
for(let i=0;i<240;i++){stepRace(miss,tick,[]);states.add(miss.runners[0].anim.animState);body=miss.obstacles[0].body;}
assert.ok(states.has('fall')&&states.has('getup')&&states.has('run'));assert.ok(body.sleep);assert.ok(body.pitch>1.3&&body.pitch<1.8);assert.ok(body.s>.1);assert.equal(miss.obstacles.length,1);assert.equal(miss.runners[0].fall,0);
const clear=setup();for(let i=0;i<60;i++)stepRace(clear,tick,i===0?['jump']:[]);
assert.equal(clear.clears,1);assert.equal(clear.obstacles[0].body,undefined);assert.equal(clear.runners[0].fall,0);
const people=[{athlete:'john',name:'John'},{athlete:'mary',name:'Mary'}];
const online=createOnlineRace(people,1);online.countdown=0;online.obstacles=[];online.pickups=[];
const [a,b]=online.runners;a.speed=b.speed=16;a.age=b.age=1;const lat=b.lat;
stepRace(online,tick,[],{0:['push']});assert.equal(b.anim.animState,'fall');assert.equal(b.impact.kind,'push');assert.ok(b.fall>1);
const started=b.s;let recovery=false;for(let i=0;i<100;i++){stepRace(online,tick,[],{1:['boost','jump']});if(b.anim.animState==='getup')recovery=true;if(b.fall>0)assert.equal(b.boost,0);}
assert.ok(recovery);assert.ok(b.lat>lat);assert.ok(b.s>started);assert.equal(b.fall,0);
const test=newHurdleBody(16,.5);for(let i=0;i<240;i++)stepHurdle(test,tick);
assert.ok(test.sleep);assert.ok(test.y>0&&test.y<.2);assert.ok(Object.values(test).every(v=>typeof v!=='number'||Number.isFinite(v)));
const rest=JSON.stringify(test);stepHurdle(test,tick);assert.equal(JSON.stringify(test),rest);
const pred=new OnlinePrediction(a,1);const hurdle=pred.sim.obstacles[0];
pred.reconcile({tick:0,time:0,countdown:0,runner:{...a,anim:{...a.anim}},resources:online.humans[0],pickups:[],hurdles:{[hurdle.id]:test},ack:0},0,0);
assert.deepEqual(hurdle.body,test);assert.notEqual(hurdle.body,test);
console.log('PASS: impulse knocks hurdle over, ground contact and friction settle it permanently, clean jump leaves it intact; push causes lateral displacement and fall/getup; recovery blocks boost; multiplayer physics snapshots reconcile.');
