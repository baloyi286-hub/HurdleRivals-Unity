// Run from web/: node career/roster.test.mjs
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {outputFiles}=await build({stdin:{contents:"export * from './career/athletes';export * from './career/progression';export * from './career/engine';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false});
const {ATHLETES,ATHLETE_IDS,newSave,loadCareer,storeCareer,train,purchase,stats,createRace,SAVE_KEY}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
assert.equal(ATHLETE_IDS.length,8);
const clips=['Idle','Crouch','Run','Jump','Land','Roll','PushLeft','PushRight','Stumble','Fall','Getup','Victory','Defeat'];
for(const id of ATHLETE_IDS){
 const a=ATHLETES[id],data=await readFile('public/models/'+a.file);
 assert.equal(data.subarray(0,4).toString(),'glTF');
 const doc=JSON.parse(data.subarray(20,20+data.readUInt32LE(12)).toString());
 assert.equal(doc.skins.length,1,id+' skin');
 assert.deepEqual(doc.animations.map(x=>x.name).sort(),[...clips].sort(),id+' animations');
 const portrait=await readFile('public/portraits/'+id+'.png');assert.equal(portrait.subarray(1,4).toString(),'PNG');
 const save={...newSave(),selected:id,coins:1000};
 assert.equal(stats(save).speed,1);assert.equal(stats(train(save,id,'strength',8,8)).strength,2);
 assert.equal(stats(purchase(save,'tempo-shoes')).maxSpeed,17);
 const race=createRace(save,30);assert.equal(race.runners[0].athlete,id);assert.equal(race.runners[0].name,a.name);assert.equal(new Set(race.runners.map(r=>r.athlete)).size,8);
}
let stored='';globalThis.localStorage={getItem:k=>k===SAVE_KEY?stored:null,setItem:(k,v)=>{stored=v}};
const legacy={...newSave(),selected:'mary',coins:242,unlocked:7,athletes:{john:newSave().athletes.john,mary:{...newSave().athletes.mary,speedXp:300}}};
stored=JSON.stringify(legacy);const migrated=loadCareer();
assert.equal(migrated.coins,242);assert.equal(migrated.unlocked,7);assert.equal(migrated.selected,'mary');assert.equal(migrated.athletes.mary.speedXp,300);assert.equal(Object.keys(migrated.athletes).length,8);
storeCareer({...migrated,selected:'nova'});assert.equal(loadCareer().selected,'nova');
console.log('PASS: eight distinct skinned models, 13 clips each, portraits, individual training and gear, eight unique runners in final race, old career save migration.');
