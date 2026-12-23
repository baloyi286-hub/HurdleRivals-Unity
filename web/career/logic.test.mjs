// Run from web/: node career/logic.test.mjs
// Bundle TS with Vite's esbuild dependency, then test without a browser.
import {build} from 'esbuild';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const temp=await mkdtemp(join(tmpdir(),'hurdle-rivals-test-'));
try{
 const res=await build({stdin:{contents:"export * from './career/progression'; export * from './career/engine';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false});
 const file=join(temp,'test.mjs');await writeFile(file,res.outputFiles[0].text);
 const {newSave,stats,train,purchase,getLevel,course,createRace,stepRace,recordRace,LEVEL_COUNT}=await import(pathToFileURL(file));
 const save=newSave();assert.equal(stats(save).speed,1);assert.equal(stats(train(save,'john','speed',8,8)).speed,2);assert.equal(stats(train(save,'mary','strength',8,8),'mary').strength,2);assert.equal(stats(train(save,'mary','strength',8,8),'john').strength,1);
 assert.equal(purchase(save,'tempo-shoes'),save);
 const rich={...save,coins:1500};const gear=purchase(purchase(rich,'velocity-shoes'),'power-gloves');
 assert.equal(gear.coins,690);assert.equal(stats(gear).pushStrength,3);assert.equal(stats(gear).maxSpeed,17.8);assert.equal(purchase(gear,'power-gloves').coins,gear.coins);
 const result=recordRace(save,{level:1,rank:1,time:8,coins:10,clears:3});assert.equal(result.save.unlocked,2);assert.ok(result.reward>100);assert.equal(recordRace(save,{level:1,rank:2,time:10,coins:0,clears:0}).save.unlocked,1);
 for(let i=1;i<=LEVEL_COUNT;i++){
  const l=getLevel(i),c=course(l);assert.equal(createRace(save,i).runners.length,l.opponents+1);
  for(const k of l.hazards)assert.ok(c.obstacles.some(o=>o.kind===k),i+' missing '+k);
  for(const s of new Set(c.obstacles.filter(o=>o.kind==='fire').map(o=>o.s)))assert.ok(c.obstacles.filter(o=>o.s===s).length<4);
  if(i>1){const prev=getLevel(i-1);assert.ok(l.distance>prev.distance&&l.aiSpeed>prev.aiSpeed&&l.opponents>=prev.opponents);}
 }
 const setup=(level,kind)=>{const race=createRace(save,level);race.countdown=0;const p=race.runners[0];race.obstacles=[{id:1,s:2,lane:p.lane,kind}];race.pickups=[];p.speed=p.maxSpeed;p.age=1;return race};
 for(const [kind,action,safe] of [['hurdle','jump',true],['roll','roll',true],['roll','jump',false],['fire','jump',false],['trap','jump',true]]){
   const r=setup(10,kind);r.obstacles[0].s=4;for(let t=0;t<.4;t+=1/60)stepRace(r,1/60,t===0?[action]:[]);assert.equal(r.clears,safe?1:0,kind+' '+action);assert.equal(r.runners[0].slow>0,!safe,kind+' penalty');
 }
 const r=setup(10,'hurdle');r.obstacles=[];r.runners=r.runners.slice(0,2);const p=r.runners[0],op=r.runners[1];op.s=1;op.lat=p.lat;op.strength=4;stepRace(r,1/60,['push']);assert.equal(op.slow,0);assert.match(r.callout,/TOO STRONG/);p.cooldown=0;p.strength=5;stepRace(r,1/60,['push']);assert.ok(op.slow>0);
 const throwing=setup(10,'hurdle');throwing.obstacles=[];throwing.runners=throwing.runners.slice(0,2);throwing.runners[1].s=10;throwing.balls=1;stepRace(throwing,1/60,['throw']);assert.equal(throwing.balls,0);for(let i=0;i<42;i++)stepRace(throwing,1/60,[]);assert.ok(throwing.runners[1].slow>0);
 // An appropriately timed level-one run must be winnable, and must complete.
 const race=createRace(save,1);for(let i=0;i<3600&&!race.done;i++){const p=race.runners[0],next=race.obstacles.find(o=>o.lane===p.lane&&o.s>p.s);let actions=[];if(next&&next.s-p.s<6&&p.y<.04)actions=['jump'];stepRace(race,1/60,actions)}
 assert.ok(race.done);assert.equal(race.done.rank,1);assert.ok(race.done.clears>=3);console.log('PASS: training, purchase, rewards, 30 courses, fire safe lane, collision rules, strength gating, throwable, race finish',race.done);
}finally{await rm(temp,{recursive:true,force:true})}
