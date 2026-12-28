// Run from web/: node career/gestures.test.mjs
import {build} from 'esbuild';
import assert from 'node:assert/strict';
const {outputFiles}=await build({entryPoints:['career/gestures.ts'],bundle:true,platform:'node',format:'esm',write:false});
const {createRaceGestures,DOUBLE_TAP_MS}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const actions=[];const g=createRaceGestures(a=>actions.push(a));const wait=ms=>new Promise(r=>setTimeout(r,ms));
function swipe(dx,dy,expected){
 g.start(1,100,100,0);g.move(1,100+dx,100+dy);
 assert.equal(actions.at(-1),expected);const count=actions.length;
 g.move(1,100+dx*2,100+dy*2);g.end(1,100+dx*2,100+dy*2,100);assert.equal(actions.length,count);
}
swipe(3,-45,'jump');swipe(3,45,'roll');swipe(-45,3,'left');swipe(45,3,'right');
assert.deepEqual(actions,['jump','roll','left','right']);
actions.length=0;
const tap=(at,x=100,y=100)=>{g.start(1,x,y,at);g.end(1,x,y,at+30);};
tap(0);assert.deepEqual(actions,[]);await wait(DOUBLE_TAP_MS+25);assert.deepEqual(actions,['push']);
actions.length=0;tap(1000);tap(1100,103,102);assert.deepEqual(actions,['boost']);await wait(DOUBLE_TAP_MS+25);assert.deepEqual(actions,['boost']);
actions.length=0;tap(2000);g.reset();await wait(DOUBLE_TAP_MS+25);assert.deepEqual(actions,[]);
g.start(1,100,100,0);g.move(1,115,100);g.end(1,100,100,30);await wait(DOUBLE_TAP_MS+25);assert.deepEqual(actions,[]);
g.start(1,100,100,0);g.cancel(1);g.end(1,100,100,30);assert.deepEqual(actions,[]);
g.start(1,100,100,0);assert.equal(g.start(2,100,100,20),false);g.move(2,155,100);g.end(2,155,100,30);g.end(1,100,100,500);assert.deepEqual(actions,[]);
console.log('PASS: four immediate swipes; one action per swipe; single tap; exclusive double tap; cancelled and multi-touch gestures; reset on pause.');
