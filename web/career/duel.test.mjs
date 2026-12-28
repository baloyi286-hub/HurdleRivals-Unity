import {build} from 'esbuild';import assert from 'node:assert/strict';
const {outputFiles}=await build({stdin:{contents:"export * from './career/progression';export * from './career/engine';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false});
const {createRace,stepRace,newSave,playerResources,getLevel}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const setup={names:['Grant','Friend']};
for(let n=1;n<=30;n++){const r=createRace(newSave(),n,setup);assert.equal(r.runners.length,getLevel(n).opponents+1);assert.equal(r.runners[0].name,'Grant');assert.equal(r.runners[1].name,'Friend');assert.equal(r.runners[0].maxSpeed,r.runners[1].maxSpeed);assert.ok(r.second);}
const r=createRace(newSave(),10,setup);r.countdown=0;r.obstacles=[];r.pickups=[];r.power=99;r.second.power=99;
stepRace(r,1/60,['left','jump'],['right','roll','boost']);
assert.equal(r.runners[0].lane,0);assert.equal(r.runners[1].lane,3);assert.ok(r.runners[0].y>0);assert.ok(r.runners[1].roll>0);assert.equal(Math.floor(r.power),99);assert.equal(Math.floor(r.second.power),64);
r.runners[0].s=r.spec.distance-.05;r.runners[0].speed=16;stepRace(r,1/60,[],[]);assert.ok(r.runners[0].finished);assert.equal(r.done,null);
r.runners[1].s=r.spec.distance-.05;r.runners[1].speed=16;stepRace(r,1/60,[],[]);assert.ok(r.done?.duel);assert.equal(r.done.duel.winner,0);assert.equal(r.done.duel.players[1].name,'Friend');
console.log('PASS: 30 multiplayer levels, fair stats, independent gestures and boost, shared world, wait for both finishers, winner.');
