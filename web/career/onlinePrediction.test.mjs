import {build} from 'esbuild';
import assert from 'node:assert/strict';
const res=await build({stdin:{contents:"export * from './career/onlinePrediction';export * from './career/engine';export * from './career/gestures';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false});
const {OnlinePrediction,createOnlineRace,stepRace,createRaceGestures,RACE_TICK}=await import('data:text/javascript;base64,'+Buffer.from(res.outputFiles[0].text).toString('base64'));
const people=[{name:'John',athlete:'john'},{name:'Mary',athlete:'mary'}];
const server=createOnlineRace(people,1);
server.countdown=0;server.obstacles=[];server.pickups=[];
const p=server.runners[0],prediction=new OnlinePrediction(p,1);
prediction.sim.obstacles=[];prediction.sim.pickups=[];
function capture(tick,ack=0){
 const {seen,...r}=p;
 return {tick,time:server.time,countdown:server.countdown,runner:{...r,anim:{...r.anim}},resources:{...server.humans[0]},pickups:[],ack};
}
let tick=0,now=0,ack=0,actions=[],outbound=[],inbound=[];
const ONE_WAY=9,RTT=ONE_WAY*2*1000/60;
function step(){
 tick++;now=tick*1000/60;
 const commands=outbound.filter(m=>m.at===tick);
 for(const c of commands){ack=c.seq;actions.push(c.action);}
 stepRace(server,RACE_TICK,[],{0:commands.map(c=>c.action)});
 if(tick%3===0)inbound.push({at:tick+ONE_WAY,snapshot:capture(tick,ack)});
 for(const m of inbound.filter(m=>m.at===tick))prediction.reconcile(m.snapshot,now,RTT);
 prediction.advance(now);
}
// Start receiving real snapshots after the round-trip transit.
for(let i=0;i<30;i++)step();
const send=action=>seq=>{outbound.push({seq,action,at:tick+ONE_WAY});return true;};
// A single short 20 px upward swipe triggers on threshold, with a 300 ms RTT.
const g=createRaceGestures(action=>prediction.input(action,now,send(action)),{swipePx:18,doubleTapMs:220});
g.start(1,100,100,now);g.move(1,100,80);
assert.equal(prediction.player.anim.animState,'jump');
assert.ok(prediction.player.y>.1,'jump must be visible immediately');
assert.equal(p.y,0,'server has not received the jump yet');
g.end(1,100,70,now+20);assert.equal(outbound.length,1,'one swipe must emit exactly one input');
for(let i=0;i<ONE_WAY-1;i++)step();
assert.ok(prediction.player.y>.4);assert.equal(p.y,0);
step();assert.ok(p.y>.1,'authoritative server accepted the first swipe');
for(let i=0;i<ONE_WAY+4;i++)step();
assert.equal(prediction.pendingCount,0,'server acknowledgement removes pending action');
assert.equal(actions.filter(a=>a==='jump').length,1);
assert.ok(prediction.player.y>0,'server reconciliation must not cancel the jump');
for(let i=0;i<60;i++)step();
assert.equal(prediction.player.y,0);assert.equal(p.y,0);
assert.equal(prediction.player.anim.animState,'run');
// Steering and rolling must move/animate locally before the server sees them.
const oldLane=p.lane;
assert.ok(prediction.input('right',now,send('right')));
assert.equal(prediction.player.lane,oldLane+1);assert.equal(p.lane,oldLane);
for(let i=0;i<30;i++)step();
assert.equal(p.lane,oldLane+1);assert.equal(prediction.pendingCount,0);
assert.ok(prediction.input('roll',now,send('roll')));
assert.equal(prediction.player.anim.animState,'roll');assert.equal(p.roll,0);
for(let i=0;i<65;i++)step();
assert.equal(prediction.player.roll,0);assert.equal(p.roll,0);
// Jump near a hurdle with measured lead; the server should clear it based on the
// first command, not because the client claims a clear.
const ahead=prediction.player.s+5;
server.obstacles=[{id:100,s:ahead,lane:p.lane,kind:'hurdle'}];prediction.sim.obstacles=server.obstacles;
assert.ok(prediction.input('jump',now,send('jump')));
for(let i=0;i<50;i++)step();
assert.equal(server.humans[0].clears,1,'server validated the correctly timed jump');
assert.equal(p.fall,0);
prediction.disconnect();assert.equal(prediction.input('jump',now,()=>true),false,'do not queue ghost inputs while disconnected');
console.log('PASS: first swipe immediately predicts jump at 300 ms RTT; ack/replay without duplicate; instant steering and roll; server-authoritative hurdle clear; disconnect protection.');
// Just-before-landing swipe is buffered once; no double jump and no change to
// the established fall/roll mechanics.
const b=createOnlineRace(people,1);b.countdown=0;b.obstacles=[];b.pickups=[];
const r=b.runners[0];r.y=.08;r.vy=-5;
stepRace(b,RACE_TICK,[],{0:['jump']});
assert.equal(r.bufferedMove,'jump');
for(let i=0;i<4;i++)stepRace(b,RACE_TICK,[],{});
assert.ok(r.vy>0&&r.y>.1&&r.anim.animState==='jump');
assert.equal(r.bufferedMove,undefined);
console.log('PASS: one near-landing swipe is buffered and jumps as soon as eligible.');

// Even when the displayed rival is slightly outside contact range, a tap
// must animate immediately rather than waiting for the server's acknowledgement.
const local=createOnlineRace(people,1),pred=new OnlinePrediction(local.runners[0],1);
local.countdown=0;local.runners[0].speed=12;
pred.reconcile({tick:10,time:0,countdown:0,runner:{...local.runners[0],anim:{...local.runners[0].anim}},resources:local.humans[0],pickups:[],ack:0},0,300);
assert.ok(pred.input('push',0,()=>true));
assert.equal(pred.player.anim.animState,'push');assert.equal(pred.player.pushDir,0);
console.log('PASS: an early forward shove animates locally without falsely applying a remote hit.');
