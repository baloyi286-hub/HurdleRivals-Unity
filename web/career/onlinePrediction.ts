// The local runner is simulated at the estimated input-arrival tick. A snapshot
// reconciles the simulation with server truth, then replays only outstanding
// inputs. No predicted collision, pickup or finish is submitted to the server.
import {createOnlineRace,stepRace,SHOVE_DURATION,SHOVE_COOLDOWN,SHOVE_MISS_COOLDOWN,canShove,type Action,type RaceResources,type Runner,type RaceState} from './engine';

import {copyHurdle,type HurdleBody} from './racePhysics';

export const RACE_TICK=1/60;
const TICK_MS=1000/60;
const MAX_LEAD_MS=450;
const MAX_PENDING=32;
export type WireRunner=Pick<Runner,'s'|'lat'|'lane'|'speed'|'y'|'finished'|'withdrawn'|'anim'> &
 Partial<Pick<Runner,'vy'|'roll'|'slow'|'fall'|'push'|'pushDir'|'cooldown'|'boost'|'age'|'bufferRemaining'|'impact'|'impactSerial'|'lateralVelocity'|'landing'|'gait'>> & {bufferedMove?:'jump'|'roll'|null};
export type PredictionSnapshot={tick:number;time:number;countdown:number;runner:WireRunner;resources:RaceResources;pickups:number[];hurdles?:Record<number,HurdleBody>;ack:number};
type Input={seq:number;tick:number;action:Action;pushDir?:number};
export class OnlinePrediction{
 readonly sim:RaceState;
 private pending:Input[]=[];
 private seq=0;
 private tick=0;
 private last:PredictionSnapshot|null=null;
 private arrival=0;
 private leadMs=100;
 private stale=false;

 constructor(runner:Runner,level:number){
  this.sim=createOnlineRace([{name:runner.name,athlete:runner.athlete}],level);
 }
 get player(){return this.sim.runners[0];}
 get resources(){return this.sim.humans![0];}
 get pendingCount(){return this.pending.length;}
 get ready(){return this.last!==null&&!this.stale;}
 get predictedTick(){return this.tick;}
 get leadSeconds(){return this.last?Math.max(0,(this.tick-this.last.tick)*RACE_TICK):0;}
 // Only one-way *outbound* wait remains after the predicted input frame.
 // The latest snapshot has already travelled one way to the phone, so RTT
 // plus time since its arrival approximates the tick the command will reach.
 private target(now:number){
  if(!this.last)return this.tick;
  if(this.last.countdown>0||this.last.runner.finished||this.last.runner.withdrawn)return this.last.tick;
  const elapsed=Math.max(0,now-this.arrival);
  const lead=Math.min(MAX_LEAD_MS,this.leadMs)+Math.min(elapsed,200);
  return this.last.tick+Math.ceil(lead/TICK_MS);
 }
 private restore(s:PredictionSnapshot){
  const r=this.player,w=s.runner;
  Object.assign(r,{...w,anim:r.anim,id:0,seen:new Set<number>(),lastS:w.s});
  Object.assign(r.anim,w.anim);
  Object.assign(r,{vy:w.vy??w.anim.vy,roll:w.roll??0,slow:w.slow??0,fall:w.fall??0,push:w.push??0,pushDir:w.pushDir??w.anim.pushDir,cooldown:w.cooldown??0,boost:w.boost??0,age:w.age??s.time,bufferedMove:w.bufferedMove??undefined,bufferRemaining:w.bufferRemaining??0,impact:w.impact?{...w.impact}:undefined,impactSerial:w.impactSerial??0,lateralVelocity:w.lateralVelocity??0,landing:w.landing??0,gait:w.gait??w.anim.gait??0});
  Object.assign(this.resources,s.resources);
  this.sim.time=s.time;this.sim.countdown=s.countdown;this.sim.done=null;this.sim.shots.length=0;
  const taken=new Set(s.pickups);for(const p of this.sim.pickups){p.taken=taken.has(p.id);p.collector=undefined;}
  for(const o of this.sim.obstacles)o.body=copyHurdle(s.hurdles?.[o.id]);
  this.tick=s.tick;
 }
 private simulateTo(to:number){
  // The cap bounds catch-up work after a frozen/inactive background tab.
  const target=Math.min(to,this.tick+60);
  while(this.tick<target){
   const next=this.tick+1,inputs=this.pending.filter(p=>p.tick===next);
   const commands:Action[]=[];
   for(const input of inputs){
    // Predict the local shove pose only. The server resolves its target and
    // any slowdown, and will correct the pose when the input is acknowledged.
    if(input.action==='push'){
     if(canShove(this.player)){
      this.player.push=SHOVE_DURATION;this.player.pushDir=input.pushDir??0;this.player.cooldown=input.pushDir===undefined?SHOVE_MISS_COOLDOWN:SHOVE_COOLDOWN;
     }
    }else if(input.action!=='throw')commands.push(input.action);
   }
   stepRace(this.sim,RACE_TICK,[],{0:commands});this.tick=next;
  }
 }
 reconcile(s:PredictionSnapshot,now:number,rttMs:number){
  if(this.last&&s.tick<this.last.tick)return;
  this.seq=Math.max(this.seq,s.ack);
  this.pending=this.pending.filter(p=>p.seq>s.ack);
  // A command that has not been acknowledged cannot have run before this
  // snapshot. Schedule it once on the next prediction tick if necessary.
  for(const p of this.pending)if(p.tick<=s.tick)p.tick=s.tick+1;
  this.last=s;this.arrival=now;this.stale=false;
  this.leadMs=Math.max(0,Math.min(MAX_LEAD_MS,Number.isFinite(rttMs)?rttMs:100));
  this.restore(s);this.simulateTo(this.target(now));
 }
 advance(now:number){
  if(!this.last)return;
  if(now-this.arrival>700){this.stale=true;return;}
  this.simulateTo(this.target(now));
 }
 // Applies before the next rendered frame, without waiting for the remote
 // server. The exact same seq is used for reconciliation/duplicate rejection.
 input(action:Action,now:number,send:(seq:number)=>boolean,pushDir?:number){
  this.advance(now);
  if(!this.last||this.sim.countdown>0||this.player.finished||this.player.withdrawn||this.pending.length>=MAX_PENDING)return false;
  const seq=++this.seq;
  if(!send(seq))return false;
  const tick=this.tick+1;
  this.pending.push({seq,tick,action,pushDir});
  if(!this.stale)this.simulateTo(tick);
  return true;
 }
 disconnect(){this.pending=[];this.stale=true;this.last=null;}
}
