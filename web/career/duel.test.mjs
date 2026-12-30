import {build} from 'esbuild';import assert from 'node:assert/strict';
const {outputFiles}=await build({stdin:{contents:"export * from './career/progression';export * from './career/engine';export * from './career/athletes';export * from './splitLayout';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false});
const {createRace,stepRace,newSave,playerResources,getLevel,ATHLETE_IDS,splitLayout}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
for(let count=2;count<=8;count++){
 const names=Array.from({length:count},(_,i)=>'Player '+(i+1)),athletes=ATHLETE_IDS.slice(0,count),slots=Array.from({length:count},(_,i)=>8-count+i);
 for(let level=1;level<=30;level++){
  const r=createRace(newSave(),level,{names,athletes,slots});
  assert.equal(r.runners.length,Math.max(count,getLevel(level).opponents+1));
  assert.equal(r.humanCount,count);assert.deepEqual(r.slots,slots);
  assert.equal(new Set(r.runners.map(p=>p.athlete)).size,r.runners.length);
  r.runners.slice(0,count).forEach((p,i)=>{assert.equal(p.name,names[i]);assert.equal(p.athlete,athletes[i]);assert.equal(p.maxSpeed,r.runners[0].maxSpeed);assert.ok(playerResources(r,i));});
 }
 const views=splitLayout(count);assert.equal(views.length,count);assert.ok(views.every(v=>v.height===.5));assert.equal(views.filter(v=>v.y===0).length,Math.ceil(count/2));assert.equal(views.filter(v=>v.y===.5).length,Math.floor(count/2));
 assert.ok(Math.abs(views.reduce((sum,v)=>sum+v.width*v.height,0)-1)<1e-6);
 for(let i=0;i<count;i++)for(let j=i+1;j<count;j++){const a=views[i],b=views[j];assert.ok(a.x+a.width<=b.x+1e-9||b.x+b.width<=a.x+1e-9||a.y+a.height<=b.y||b.y+b.height<=a.y,'views cannot overlap');}
}
const r=createRace(newSave(),1,{names:ATHLETE_IDS,athletes:ATHLETE_IDS,slots:[0,1,2,3,4,5,6,7]});
r.countdown=0;r.obstacles=[];r.pickups=[];for(let i=0;i<8;i++)playerResources(r,i).power=99;
stepRace(r,1/60,['left','jump'],{1:['right','roll','boost'],3:['jump'],5:['boost'],7:['left','roll']});
assert.equal(r.runners[0].lane,0);assert.equal(r.runners[1].lane,3);assert.ok(r.runners[0].y>0);assert.ok(r.runners[1].roll>0);assert.equal(Math.floor(r.power),99);assert.equal(Math.floor(playerResources(r,1).power),64);assert.ok(r.runners[3].y>0);assert.equal(Math.floor(playerResources(r,5).power),64);assert.ok(r.runners[7].roll>0);assert.equal(r.runners[2].y,0);
for(let i=0;i<7;i++){r.runners[i].s=r.spec.distance-.05;r.runners[i].speed=16;}
stepRace(r,1/60,[],{});assert.ok(r.runners.slice(0,7).every(p=>p.finished));assert.equal(r.done,null);
r.runners[7].s=r.spec.distance-.05;r.runners[7].speed=16;stepRace(r,1/60,[],{});assert.ok(r.done?.duel);assert.equal(r.done.duel.players.length,8);assert.equal(r.done.duel.players[7].athlete,'sam');assert.ok(r.done.duel.players.every(p=>p.time>0));
console.log('PASS: all 30 levels, 2–8 unique athletes and equal human stats, 2–8 non-overlapping top/bottom view layouts, independent controls and resources for 8, wait for all finishers.');
