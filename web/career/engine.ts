import {getLevel,stats,type CareerSave,type LevelSpec,type ObstacleKind,type RaceResult} from './progression';
import type {AthleteAnimState,AthleteId,RunnerAnimData} from '../types';
import {LANE_CENTERS} from '../trackMath';
import {ATHLETE_IDS,athleteName} from './athletes';
import {newHurdleBody,stepHurdle,nearestLane,type ImpactKind,type Impact,type HurdleBody} from './racePhysics';
export type Action='left'|'right'|'jump'|'roll'|'push'|'throw'|'boost';
export type RaceObstacle={id:number;s:number;lane:number;kind:ObstacleKind;body?:HurdleBody};
export type Pickup={id:number;s:number;lane:number;kind:'coin'|'ball';taken:boolean;collector?:number;predictedCollector?:number};
export type Runner={withdrawn?:boolean;bufferedMove?:'jump'|'roll';bufferRemaining?:number;id:number;athlete:AthleteId;name:string;s:number;lat:number;lane:number;speed:number;maxSpeed:number;strength:number;y:number;vy:number;roll:number;slow:number;fall:number;push:number;pushDir:number;shoveWindow?:number;cooldown:number;boost:number;finished:number;seen:Set<number>;anim:RunnerAnimData;age:number;nextDecision:number;lastS:number;impact?:Impact;impactSerial?:number;lateralVelocity?:number;landing?:number;gait?:number};
export type Shot={id:number;target:number;fromS:number;fromLat:number;fromY?:number;age:number;duration:number;finished:boolean};
export type RaceResources={coins:number;balls:number;clears:number;power:number;callout:string;calloutTime:number;throwCooldown:number};
export type OnlineRunner={athlete:AthleteId;name:string};
export type RaceState={humans?:Record<number,RaceResources>;spec:LevelSpec;time:number;countdown:number;runners:Runner[];obstacles:RaceObstacle[];pickups:Pickup[];shots:Shot[];coins:number;balls:number;clears:number;power:number;callout:string;calloutTime:number;done:RaceResult|null;nextShot:number;random:()=>number;throwCooldown:number;};
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
const rng=(seed:number)=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const smooth=(cur:number,to:number,rate:number,dt:number)=>cur+(to-cur)*(1-Math.exp(-rate*dt));
export function course(spec:LevelSpec):{obstacles:RaceObstacle[];pickups:Pickup[]}{
 const rand=rng(spec.level*3389+1207),obstacles:RaceObstacle[]=[],pickups:Pickup[]=[];let id=0;
 for(let row=0;row<spec.rows;row++){
  const s=22+row*(spec.distance-40)/Math.max(1,spec.rows-1);
  const kinds=spec.hazards;
  let kind:ObstacleKind=row===0?'hurdle':kinds[(row-1)%kinds.length];
  const open=Math.floor(rand()*4);
  for(let lane=0;lane<4;lane++){
   // Fire cannot be jumped: guarantee at least one clear lane, even late in the campaign.
   if(kind==='fire'&&(lane===open||lane===(open+1)%4))continue;
   if(kind==='trap'&&(lane===open||lane===(open+2)%4))continue;
   if((kind==='hurdle'||kind==='roll')&&row%3===2&&lane===open)continue;
   obstacles.push({id:++id,s,lane,kind});
  }
  pickups.push({id:++id,s:s-8,lane:(open+1)%4,kind:spec.level>=3&&row%2===1?'ball':'coin',taken:false});
  if(row%2===0)pickups.push({id:++id,s:s+5,lane:open,kind:'coin',taken:false});
 }
 return {obstacles,pickups};
}
function anim():RunnerAnimData{return {animState:'crouch',stateTime:0,speedRatio:0,lateralLean:0,pushDir:1,y:0,vy:0,surging:false};}
function runner(id:number,athlete:AthleteId,name:string,lane:number,s:number,maxSpeed:number,strength:number):Runner{
 return {id,athlete,name,s,lat:LANE_CENTERS[lane],lane,speed:0,maxSpeed,strength,y:0,vy:0,roll:0,slow:0,fall:0,push:0,pushDir:1,cooldown:0,boost:0,finished:0,seen:new Set(),anim:anim(),age:0,nextDecision:0,lastS:s};
}
export function createRace(save:CareerSave,level:number):RaceState{
 const spec=getLevel(level),st=stats(save),p=runner(0,save.selected,save.name.trim()||athleteName(save.selected),1,0,st.maxSpeed,st.pushStrength);
 const available=ATHLETE_IDS.filter(id=>id!==p.athlete);
 const rivals=Array.from({length:spec.opponents},(_,i)=>{
  const lane=[2,0,3,1,2,0,3][i],athlete=available[i];return runner(i+1,athlete,athleteName(athlete),lane,i<3?0:-2.4-Math.floor((i-3)/4)*2.4,spec.aiSpeed+(i%3)*0.27,spec.aiStrength+(i%3===2?1:0));
 });
 return {spec,time:0,countdown:3,runners:[p,...rivals],...course(spec),shots:[],coins:0,balls:0,clears:0,power:28,callout:'',calloutTime:0,done:null,nextShot:0,random:rng(level*9127),throwCooldown:0};
}
export function createOnlineRace(players:OnlineRunner[],level:number):RaceState{
 const spec=getLevel(level),resources=()=>({coins:0,balls:0,clears:0,power:28,callout:'',calloutTime:0,throwCooldown:0});
 const runners=players.map((p,i)=>runner(i,p.athlete,p.name,[1,2,0,3][i%4],i<4?0:-1.35,16.2,1));
 return {spec,time:0,countdown:3,runners,...course(spec),shots:[],...resources(),humans:Object.fromEntries(runners.map(r=>[r.id,resources()])),done:null,nextShot:0,random:rng(level*9127)};
}
const human=(s:RaceState,id:number)=>s.humans?s.humans[id]:id===0?s:undefined;
const tell=(s:RaceResources,text:string,time=1.4)=>{s.callout=text;s.calloutTime=time;};
const jump=(r:Runner)=>{if(r.y<.04&&r.roll<=0&&r.fall<=0){r.vy=10.6;r.y=.025;return true;}return false;};
const roll=(r:Runner)=>{if(r.y<.06&&r.roll<=0&&r.fall<=0){r.roll=.72;return true;}return false;};
function jumpOrRoll(s:RaceState,r:Runner,action:'jump'|'roll'){
 const success=action==='jump'?jump(r):roll(r);
 if(success){r.bufferedMove=undefined;r.bufferRemaining=0;return;}
 // Online only: accept a swipe just before landing or recovery. Never
 // double-jump, skip a fall penalty or queue an input far in advance.
 if(s.humans&&((r.fall>0&&r.fall<=.14)||(r.roll>0&&r.roll<=.14)||(r.y>0&&r.vy<0&&r.y/-r.vy<.14))){
  r.bufferedMove=action;r.bufferRemaining=.18;
 }
}
// Impact transfers forward momentum to the ground/obstacle and lateral
// momentum to the target. Falling and standing up are distinct phases.
function knockDown(r:Runner,kind:ImpactKind,side:number,force:number,forward=1){
 if(r.fall>0)return;
 const down=kind==='fire'?.94:kind==='push'?.72:.76,recover=.78;
 r.impact={serial:(r.impactSerial??0)+1,kind,side,forward,force,down,recover};
 r.impactSerial=r.impact.serial;r.fall=down+recover;
 r.slow=Math.max(r.slow,r.fall+.22);r.roll=0;r.push=0;r.shoveWindow=0;r.boost=0;r.landing=0;
 r.lateralVelocity=side*(kind==='push'?Math.min(4.8,2.7+force*.2):kind==='ball'?1.7:.8);
 // Momentum goes in the direction of contact. A rear shove carries the
 // victim forward briefly before friction stops the fallen body.
 r.speed= r.speed*(kind==='push'?.57:.45)+(kind==='push'||kind==='ball'?force*.32*forward:0);
 // Preserve airborne height; gravity continues through the impact.
 if(r.y<.04){r.y=0;r.vy=0;}
}
// Front contact has priority over adjacent athletes. The reach includes
// arm extension and the player's approach during a tap/short network trip.
// Exact centre overlap is contact, not a gap. Never forward-shove a runner
// behind or in another lane ahead of the attacker.
export const FRONT_SHOVE_REACH=3.0;
export const FRONT_SHOVE_WIDTH=1.25;
export const SHOVE_DURATION=.38;
export const SHOVE_COOLDOWN=1.05;
export const SHOVE_MISS_COOLDOWN=.45;
export const SHOVE_CONTACT_WINDOW=.30;
const onFeet=(r:Runner)=>!r.finished&&!r.withdrawn&&r.fall<=0&&r.roll<=0&&r.y<.25&&r.vy<=0;
export const canShove=(r:Runner)=>onFeet(r)&&r.cooldown<=0;
export function shoveDirection(attacker:Runner,target:Runner):number|undefined{
 if(target.id===attacker.id||target.finished||target.withdrawn||target.fall>0||Math.abs(target.y-attacker.y)>.65)return;
 const ds=target.s-attacker.s,dx=target.lat-attacker.lat;
 if(ds>=0&&ds<=FRONT_SHOVE_REACH&&Math.abs(dx)<=FRONT_SHOVE_WIDTH)return 0;
 if(ds>=-.65&&ds<=1.25&&Math.abs(dx)>.50&&Math.abs(dx)<=2.65)return Math.sign(dx);
}
export function findShoveTarget(runners:Runner[],attacker:Runner){
 return runners.filter(r=>shoveDirection(attacker,r)!==undefined).sort((a,b)=>{
  const frontA=shoveDirection(attacker,a)===0,frontB=shoveDirection(attacker,b)===0;
  return Number(frontB)-Number(frontA)||Math.hypot(a.s-attacker.s,a.lat-attacker.lat)-Math.hypot(b.s-attacker.s,b.lat-attacker.lat)||a.id-b.id;
 })[0];
}
function attack(s:RaceState,attacker:Runner,target:Runner){
 const dir=shoveDirection(attacker,target);if(dir===undefined)return;
 attacker.shoveWindow=0;attacker.push=SHOVE_DURATION;attacker.pushDir=dir;attacker.cooldown=SHOVE_COOLDOWN;
 if(attacker.strength>=target.strength&&target.fall<=0){knockDown(target,'push',attacker.pushDir,Math.min(9,4+(attacker.strength-target.strength)*.6),dir===0?1:.28);target.slow=Math.max(target.slow,1.5+Math.min(1,(attacker.strength-target.strength)*.12));const a=human(s,attacker.id),t=human(s,target.id);if(a)tell(a,'SHOVE LANDED!');if(t)tell(t,'RIVAL SHOVED YOU!',1);}
 else {const a=human(s,attacker.id);if(a)tell(a,target.fall>0?'RIVAL IS RECOVERING':'TOO STRONG — TRAIN STRENGTH',1.8);}
}
// A missed tap still initiates a forward, two-handed reach. Check real
// contact on the next few simulation ticks as the runners close the gap
// or finish changing lanes. No hit is awarded merely for pressing push.
function startShove(s:RaceState,p:Runner,h:RaceResources){
 if(!canShove(p)){
  if(p.fall>0||p.roll>0||p.y>=.25||p.vy>0)tell(h,'SHOVE WHILE ON YOUR FEET',.8);
  return;
 }
 const target=findShoveTarget(s.runners,p);
 if(target){attack(s,p,target);return;}
 p.push=SHOVE_DURATION;p.pushDir=0;p.cooldown=SHOVE_MISS_COOLDOWN;
 p.shoveWindow=SHOVE_CONTACT_WINDOW;
}
function finishShoveWindow(s:RaceState,p:Runner,h:RaceResources,dt:number){
 if(!(p.shoveWindow && p.shoveWindow>0))return;
 if(!onFeet(p)){p.shoveWindow=0;return;}
 const target=findShoveTarget(s.runners,p);
 if(target){attack(s,p,target);return;}
 p.shoveWindow=Math.max(0,p.shoveWindow-dt);
 if(p.shoveWindow===0)tell(h,'GET CLOSER TO SHOVE',1);
}
function chooseAI(s:RaceState,r:Runner){
 if(r.finished||r.fall>0)return;
 const upcoming=s.obstacles.find(o=>o.s>r.s+.05&&o.s-r.s<18&&o.lane===r.lane&&!o.body&&!r.seen.has(o.id)&&!r.seen.has(-o.id));
 if(upcoming){
  const ds=upcoming.s-r.s;
  if(upcoming.kind==='fire'||upcoming.kind==='trap'){
   const blocked=new Set(s.obstacles.filter(o=>o.s===upcoming.s&&(o.kind==='fire'||o.kind==='trap')).map(o=>o.lane));
   const safe=[0,1,2,3].filter(l=>!blocked.has(l)).sort((a,b)=>Math.abs(a-r.lane)-Math.abs(b-r.lane));
   if(safe.length&&ds<17)r.lane=safe[0];
  }else if(upcoming.kind==='hurdle'&&ds<r.speed*.31+1&&r.y<.05&&r.roll===0){
   if(s.random()<.60+s.spec.level*.01)jump(r);r.seen.add(-upcoming.id);
  }else if(upcoming.kind==='roll'&&ds<r.speed*.32+1&&r.y<.05&&r.roll===0){
   if(s.random()<.68+s.spec.level*.008)roll(r);r.seen.add(-upcoming.id);
  }
 }
 if(s.time>=r.nextDecision){
  r.nextDecision=s.time+1.2+s.random()*1.5;
  if(s.spec.level>=5&&r.cooldown<=0&&s.random()<.17){
   const p=s.runners[0];if(Math.abs(r.lat-p.lat)<1.8&&r.y<.1&&p.y<.1&&shoveDirection(r,p)!==undefined)attack(s,r,p);
  }
 }
}
function setAnim(r:Runner,state:AthleteAnimState,dt:number,oldLat:number){
 const a=r.anim;if(a.animState!==state){a.animState=state;a.stateTime=0;}else a.stateTime+=dt;
 r.gait=((r.gait??0)+dt*clamp(r.speed/7.6,.15,2.55))%1;
 a.gait=r.gait;a.impact=r.fall>0?r.impact:undefined;
 a.speedRatio=r.speed/16.2;a.lateralLean=clamp((r.lat-oldLat)/Math.max(.001,dt)/7,-1,1);a.pushDir=r.pushDir;a.y=r.y;a.vy=r.vy;a.surging=r.boost>0;
}
export function currentRank(s:RaceState):number{
 const p=s.runners[0];return 1+s.runners.slice(1).filter(r=>p.finished?(r.finished>0&&r.finished<=p.finished):(r.finished>0||r.s>p.s+.025)).length;
}
export function stepRace(s:RaceState,dt:number,actions:Action[],onlineActions?:Record<number,Action[]>){
 if(s.done)return;
 dt=clamp(dt,0,.05);if(dt<=0)return;
 if(s.countdown>0){s.countdown=Math.max(0,s.countdown-dt);return;}
 s.time+=dt;
 for(const o of s.obstacles)if(o.body)stepHurdle(o.body,dt);
 for(const p of s.runners){
 const h=human(s,p.id);if(!h||p.finished||p.withdrawn)continue;
 h.calloutTime=Math.max(0,h.calloutTime-dt);h.throwCooldown=Math.max(0,h.throwCooldown-dt);
 for(const action of (s.humans?onlineActions?.[p.id]??[]:actions)){
  if((action==='left'||action==='right')&&p.fall<=0)p.lane=clamp(p.lane+(action==='left'?-1:1),0,3);
  else if(action==='jump'||action==='roll')jumpOrRoll(s,p,action);
  else if(action==='boost'&&p.fall<=0){if(h.power>=35&&p.boost<=0){h.power-=35;p.boost=2.0;tell(h,'BOOST!',.8);}else if(p.boost<=0)tell(h,'BUILD POWER TO BOOST',1);}
  else if(action==='push')startShove(s,p,h);
  else if(action==='throw'&&h.throwCooldown<=0&&p.fall<=0){
   const target=s.runners.filter(r=>r.id!==p.id&&!r.finished&&!r.withdrawn&&r.s>p.s+.3&&r.s-p.s<=30).sort((a,b)=>a.s-b.s)[0];
   if(!h.balls)tell(h,'COLLECT A DISC FIRST',1);else if(!target)tell(h,'NO RIVAL AHEAD IN RANGE',1);
   else {h.balls--;h.throwCooldown=.7;s.shots.push({id:++s.nextShot,target:target.id,fromS:p.s,fromLat:p.lat,fromY:p.y+1.12,age:0,duration:.29+Math.min(.62,(target.s-p.s)/48),finished:false});tell(h,'DISC AWAY!',.6);}
  }
 }
 finishShoveWindow(s,p,h,dt);
 }
 for(const r of s.runners){
  if(r.withdrawn){setAnim(r,'idle',dt,r.lat);continue;}
  if(r.finished){setAnim(r,s.humans?(s.runners.some(o=>o.id!==r.id&&o.finished>0&&(o.finished<r.finished||(o.finished===r.finished&&o.id<r.id)))?'defeat':'victory'):(r.id===0&&currentRank(s)===1?'victory':'idle'),dt,r.lat);continue;}
  const wasFalling=r.fall>0;r.lastS=r.s;r.age+=dt;r.landing=Math.max(0,(r.landing??0)-dt);r.roll=Math.max(0,r.roll-dt);r.slow=Math.max(0,r.slow-dt);r.fall=Math.max(0,r.fall-dt);r.push=Math.max(0,r.push-dt);r.cooldown=Math.max(0,r.cooldown-dt);r.boost=Math.max(0,r.boost-dt);
  const h=human(s,r.id);if(!h)chooseAI(s,r);
  if(s.humans&&r.bufferedMove){
   if((r.bufferRemaining??0)>0){
    if(r.bufferedMove==='jump'?jump(r):roll(r)){r.bufferedMove=undefined;r.bufferRemaining=0;}
    else r.bufferRemaining=Math.max(0,(r.bufferRemaining??0)-dt);
   }else r.bufferedMove=undefined;
  }
  const oldLat=r.lat;
  if(r.fall>0){
   r.lateralVelocity=(r.lateralVelocity??0)*Math.exp(-4.6*dt);
   r.lat=clamp(r.lat+r.lateralVelocity*dt,-4.02,4.02);
   r.lane=nearestLane(r.lat);
  }else{if(wasFalling)r.lane=nearestLane(r.lat);r.lat=smooth(r.lat,LANE_CENTERS[r.lane],10,dt);r.lateralVelocity=0;}
  const oldY=r.y;
  if(r.y>0||r.vy>0){r.vy-=26*dt;r.y=Math.max(0,r.y+r.vy*dt);if(r.y===0){r.vy=0;if(oldY>0&&!r.fall)r.landing=.16;}}
  const speed=r.fall>0?(r.fall>(r.impact?.recover??.64)?0:r.maxSpeed*.11):r.slow>0?r.maxSpeed*.54:r.roll>0?r.maxSpeed*.85:r.maxSpeed+(r.boost>0?5.2:0);
  r.speed=smooth(r.speed,speed,r.fall>0?8:r.age<.8?5:7,dt);r.s+=r.speed*dt;
  for(const o of s.obstacles){
   const contact=o.s-(o.kind==='hurdle'?.33:0);
   if(contact>r.s)break;
   if(contact<=r.lastS||r.seen.has(o.id)||o.body)continue;
   r.seen.add(o.id);
   if(Math.abs(r.lat-LANE_CENTERS[o.lane])>1.03)continue;
   const safe=o.kind==='hurdle'?(r.y>.88):o.kind==='roll'?(r.roll>0&&r.y<.1):o.kind==='trap'?(r.y>.4):false;
   if(safe){if(h){h.clears++;h.power=Math.min(100,h.power+12);tell(h,o.kind==='roll'?'CLEAN ROLL!':'CLEAN CLEAR!',.7);}}
   else{r.slow=Math.max(r.slow,o.kind==='fire'?2.3:o.kind==='trap'?1.6:1.25);
    if(o.kind==='hurdle')o.body=newHurdleBody(r.speed,clamp((r.lat-LANE_CENTERS[o.lane])/.95,-1,1));
    if(o.kind!=='trap')knockDown(r,o.kind,0,clamp(r.speed*.48,3,9));else r.speed*=.68;
    if(h)tell(h,o.kind==='fire'?'FIRE — CHANGE LANES!':o.kind==='roll'?'ROLL UNDER THE BAR!':o.kind==='trap'?'TRAP — SLOWED!':'HURDLE HIT!',1.2);}
  }
  if(h){
   if(r.fall<=0)for(const item of s.pickups)if(!item.taken&&Math.abs(r.s-item.s)<1.25&&Math.abs(r.lat-LANE_CENTERS[item.lane])<.9&&r.y<1.1){
    item.taken=true;item.collector=r.id;if(item.kind==='coin'){h.coins+=5;h.power=Math.min(100,h.power+4);tell(h,'+5 COINS',.6);}else{h.balls=Math.min(3,h.balls+1);tell(h,'DISC COLLECTED',.8);}
   }
   h.power=Math.min(100,h.power+dt*1.6);
  }
  // Small side-to-side separation prevents two bodies sharing an exact lane centre.
  for(const other of s.runners){if(other.id>=r.id||other.finished||other.withdrawn)continue;if(Math.abs(r.s-other.s)<.55&&Math.abs(r.lat-other.lat)<.45){r.lat=clamp(r.lat+(r.lat>=other.lat?.12:-.12),-4.02,4.02);}}
  const state:AthleteAnimState=r.fall>0?(r.fall<=(r.impact?.recover??.64)?'getup':'fall'):r.roll>0?'roll':r.push>0?'push':r.y>0?'jump':(r.landing??0)>0?'land':r.slow>0?'stumble':r.speed<3?'accel':'run';
  setAnim(r,state,dt,oldLat);
  if(r.s>=s.spec.distance){r.finished=s.time-dt+clamp((s.spec.distance-r.lastS)/Math.max(1,r.speed),0,dt);r.s=s.spec.distance;}
 }
 for(const shot of s.shots){if(shot.finished)continue;shot.age+=dt;if(shot.age>=shot.duration){shot.finished=true;const target=s.runners[shot.target];if(!target.finished&&!target.withdrawn){const side=clamp((target.lat-shot.fromLat)/Math.max(1,target.s-shot.fromS),-.75,.75);knockDown(target,'ball',side,5.6,1);target.slow=Math.max(target.slow,2.1);const h=human(s,target.id);if(h)tell(h,'HIT BY A DISC!',1);if(!s.humans)tell(s,'DIRECT HIT — RIVAL SLOWED!',1);}}}
 s.shots=s.shots.filter(q=>!q.finished);
 const p=s.runners[0];if(!s.humans&&p.finished){s.done={rank:currentRank(s),time:p.finished,coins:s.coins,clears:s.clears,level:s.spec.level};p.anim.animState=s.done.rank===1?'victory':'defeat';}
}
// Guided aerodynamic arc to the selected rival's current torso. A shallow
// upward launch, curved lateral approach, and falling final approach keep
// the disc flight legible and give both phones the same impact endpoint.
export function discFlight(shot:Shot,target:Runner,age=shot.age){
 const t=clamp(age/Math.max(.01,shot.duration),0,1);
 const lateral=t*t*(3-2*t),ds=target.s-shot.fromS,dx=target.lat-shot.fromLat;
 const fromY=shot.fromY??1.12,toY=target.y+(target.fall>0?.48:1.03);
 const y=fromY+(toY-fromY)*t+Math.sin(Math.PI*t)*(.24+Math.min(.57,Math.abs(ds)*.016));
 const heading=Math.atan2(dx*6*t*(1-t),Math.max(.1,ds));
 return {s:shot.fromS+ds*t,lat:shot.fromLat+dx*lateral,y,heading,bank:clamp(-heading*.7,-.42,.42),pitch:.18*(1-2*t),spin:age*29};
}
export function nextObstacle(s:RaceState){const p=s.runners[0];return s.obstacles.find(o=>!o.body&&o.s>=p.s&&o.lane===p.lane&&o.s-p.s<25);}
