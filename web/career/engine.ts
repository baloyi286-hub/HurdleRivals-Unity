import {getLevel,stats,type CareerSave,type LevelSpec,type ObstacleKind,type RaceResult} from './progression';
import type {AthleteAnimState,AthleteId,RunnerAnimData} from '../types';
import {ATHLETE_IDS,athleteName} from './athletes';
import {LANE_CENTERS} from '../trackMath';
export type Action='left'|'right'|'jump'|'roll'|'push'|'throw'|'boost';
export type RaceObstacle={id:number;s:number;lane:number;kind:ObstacleKind};
export type Pickup={id:number;s:number;lane:number;kind:'coin'|'ball';taken:boolean;collector?:number;predictedCollector?:number};
export type Runner={id:number;athlete:AthleteId;name:string;s:number;lat:number;lane:number;speed:number;maxSpeed:number;strength:number;y:number;vy:number;roll:number;slow:number;fall:number;push:number;pushDir:number;cooldown:number;boost:number;finished:number;seen:Set<number>;anim:RunnerAnimData;age:number;nextDecision:number;lastS:number};
export type Shot={id:number;source:number;target:number;fromS:number;fromLat:number;age:number;duration:number;finished:boolean};
export type PlayerResources={coins:number;balls:number;clears:number;power:number;callout:string;calloutTime:number;throwCooldown:number};
export type DuelSetup={names:string[];athletes?:AthleteId[];slots?:number[]};
export type RaceState={humanCount:number;slots:number[];others:PlayerResources[];spec:LevelSpec;time:number;countdown:number;runners:Runner[];obstacles:RaceObstacle[];pickups:Pickup[];shots:Shot[];coins:number;balls:number;clears:number;power:number;callout:string;calloutTime:number;done:RaceResult|null;nextShot:number;random:()=>number;throwCooldown:number;};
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
const freshResources=():PlayerResources=>({coins:0,balls:0,clears:0,power:28,callout:'',calloutTime:0,throwCooldown:0});
export function playerResources(s:RaceState,id:number):PlayerResources|null{return id===0?s:s.others[id-1]??null;}
export function createRace(save:CareerSave,level:number,duel?:DuelSetup):RaceState{
 const spec=getLevel(level),st=stats(save),humanCount=duel?Math.max(2,Math.min(8,duel.names.length)):1;
 const selected:AthleteId[]=[];
 for(let i=0;i<humanCount;i++){
  const preferred=duel?.athletes?.[i]??(i===0?save.selected:undefined);
  selected.push(preferred&&!selected.includes(preferred)?preferred:ATHLETE_IDS.find(a=>!selected.includes(a))!);
 }
 const remaining=ATHLETE_IDS.filter(id=>!selected.includes(id));
 const count=Math.max(humanCount,spec.opponents+1),runners:Runner[]=[];
 const speed=Math.max(16.2,spec.aiSpeed+.65),strength=spec.aiStrength+1;
 for(let i=0;i<count;i++){
  const human=i<humanCount,athlete=human?selected[i]:remaining[i-humanCount],lane=[1,2,0,3][i%4];
  const name=human?(duel?.names[i]||save.name.trim()||athleteName(athlete)):athleteName(athlete);
  runners.push(runner(i,athlete,name,lane,i<4?0:-2.4,
   human?(duel?speed:st.maxSpeed):spec.aiSpeed+((i-1)%3)*.27,
   human?(duel?strength:st.pushStrength):spec.aiStrength+((i-1)%3===2?1:0)));
 }
 return {spec,time:0,countdown:3,runners,...course(spec),shots:[],...freshResources(),humanCount,slots:duel?.slots??Array.from({length:humanCount},(_,i)=>i),others:Array.from({length:humanCount-1},freshResources),done:null,nextShot:0,random:rng(level*9127)};
}
const tell=(s:RaceState,text:string,time=1.4,id=0)=>{const res=playerResources(s,id);if(res){res.callout=text;res.calloutTime=time;}};
const jump=(r:Runner)=>{if(r.y<.04&&r.roll<=0&&r.fall<=0){r.vy=10.6;r.y=.025;return true;}return false;};
const roll=(r:Runner)=>{if(r.y<.06&&r.roll<=0&&r.fall<=0){r.roll=.72;return true;}return false;};
function attack(s:RaceState,attacker:Runner,target:Runner){
 attacker.push=.3;attacker.pushDir=target.lat>=attacker.lat?1:-1;attacker.cooldown=1.05;
 if(attacker.strength>=target.strength){target.slow=Math.max(target.slow,1.5+Math.min(1,(attacker.strength-target.strength)*.12));tell(s,'SHOVE LANDED!',1.4,attacker.id);tell(s,'RIVAL SHOVED YOU!',1,target.id);}
 else tell(s,'TOO STRONG — TRAIN STRENGTH',1.8,attacker.id);
}
function chooseAI(s:RaceState,r:Runner){
 if(r.finished)return;
 const upcoming=s.obstacles.find(o=>o.s>r.s+.05&&o.s-r.s<18&&o.lane===r.lane&&!r.seen.has(o.id)&&!r.seen.has(-o.id));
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
   const p=s.runners.slice(0,s.humanCount).find(h=>!h.finished&&Math.abs(r.s-h.s)<1.9&&Math.abs(r.lat-h.lat)<1.8);if(p)attack(s,r,p);
  }
 }
}
function setAnim(r:Runner,state:AthleteAnimState,dt:number,oldLat:number){
 const a=r.anim;if(a.animState!==state){a.animState=state;a.stateTime=0;}else a.stateTime+=dt;
 a.speedRatio=r.speed/16.2;a.lateralLean=clamp((r.lat-oldLat)/Math.max(.001,dt)/7,-1,1);a.pushDir=r.pushDir;a.y=r.y;a.vy=r.vy;a.surging=r.boost>0;
}
export function currentRank(s:RaceState,id=0):number{
 const p=s.runners[id];return 1+s.runners.filter(r=>r.id!==id&&(p.finished?(r.finished>0&&(r.finished<p.finished||(r.finished===p.finished&&r.id<id))):(r.finished>0||r.s>p.s+.025))).length;
}
export function stepRace(s:RaceState,dt:number,actions:Action[],otherActions:Record<number,Action[]>={}){
 if(s.done)return;
 dt=clamp(dt,0,.05);if(dt<=0)return;
 if(s.countdown>0){s.countdown=Math.max(0,s.countdown-dt);return;}
 s.time+=dt;
 for(const res of [s,...s.others])if(res){res.calloutTime=Math.max(0,res.calloutTime-dt);res.throwCooldown=Math.max(0,res.throwCooldown-dt);}
 for(let id=0;id<s.humanCount;id++){
 const p=s.runners[id],res=playerResources(s,id)!;
 if(p.finished)continue;
 for(const action of (id===0?actions:otherActions[id]??[])){
  if(action==='left'||action==='right')p.lane=clamp(p.lane+(action==='left'?-1:1),0,3);
  else if(action==='jump')jump(p);
  else if(action==='roll')roll(p);
  else if(action==='boost'){if(res.power>=35&&p.boost<=0){res.power-=35;p.boost=2.0;tell(s,'BOOST!',.8,id);}else if(p.boost<=0)tell(s,'BUILD POWER TO BOOST',1,id);}
  else if(action==='push'&&p.cooldown<=0&&p.fall<=0){
   const target=s.runners.filter(r=>r.id!==id&&!r.finished&&Math.abs(r.s-p.s)<3&&Math.abs(r.lat-p.lat)<2.65).sort((a,b)=>Math.abs(a.s-p.s)-Math.abs(b.s-p.s))[0];
   if(target)attack(s,p,target);else tell(s,'GET CLOSER TO SHOVE',1,id);
  }else if(action==='throw'&&res.throwCooldown<=0){
   const target=s.runners.filter(r=>r.id!==id&&!r.finished&&r.s>p.s+.3&&r.s-p.s<=30).sort((a,b)=>a.s-b.s)[0];
   if(!res.balls)tell(s,'COLLECT A BALL FIRST',1,id);else if(!target)tell(s,'NO RIVAL AHEAD IN RANGE',1,id);
   else {res.balls--;res.throwCooldown=.7;s.shots.push({id:++s.nextShot,source:id,target:target.id,fromS:p.s,fromLat:p.lat,age:0,duration:.33+Math.min(.35,(target.s-p.s)/80),finished:false});tell(s,'BALL AWAY!',.6,id);}
  }
 }
 }
 for(const r of s.runners){
  const res=playerResources(s,r.id);
  if(r.finished){setAnim(r,res&&currentRank(s,r.id)===1?'victory':'idle',dt,r.lat);continue;}
  r.lastS=r.s;r.age+=dt;r.roll=Math.max(0,r.roll-dt);r.slow=Math.max(0,r.slow-dt);r.fall=Math.max(0,r.fall-dt);r.push=Math.max(0,r.push-dt);r.cooldown=Math.max(0,r.cooldown-dt);r.boost=Math.max(0,r.boost-dt);
  if(!res)chooseAI(s,r);
  const oldLat=r.lat;
  r.lat=smooth(r.lat,LANE_CENTERS[r.lane],10,dt);
  const oldY=r.y;
  if(r.y>0||r.vy>0){r.vy-=26*dt;r.y=Math.max(0,r.y+r.vy*dt);if(r.y===0)r.vy=0;}
  const speed=r.fall>0?r.maxSpeed*.22:r.slow>0?r.maxSpeed*.54:r.roll>0?r.maxSpeed*.85:r.maxSpeed+(r.boost>0?5.2:0);
  r.speed=smooth(r.speed,speed,r.age<.8?5:7,dt);r.s+=r.speed*dt;
  for(const o of s.obstacles){
   if(o.s>r.s)break;
   if(o.s<=r.lastS||r.seen.has(o.id))continue;
   r.seen.add(o.id);
   if(Math.abs(r.lat-LANE_CENTERS[o.lane])>1.03)continue;
   const safe=o.kind==='hurdle'?(r.y>.56):o.kind==='roll'?(r.roll>0&&r.y<.1):o.kind==='trap'?(r.y>.4):false;
   if(safe){if(res){res.clears++;res.power=Math.min(100,res.power+12);tell(s,o.kind==='roll'?'CLEAN ROLL!':'CLEAN CLEAR!',.7,r.id);}}
   else{r.slow=Math.max(r.slow,o.kind==='fire'?2.3:o.kind==='trap'?1.6:1.25);if(o.kind!=='trap'){r.fall=.45;r.roll=0;r.y=0;r.vy=0;}else r.speed*=.68;
    if(res)tell(s,o.kind==='fire'?'FIRE — CHANGE LANES!':o.kind==='roll'?'ROLL UNDER THE BAR!':o.kind==='trap'?'TRAP — SLOWED!':'HURDLE HIT!',1.2,r.id);}
  }
  if(res){
   for(const item of s.pickups)if(!item.taken&&Math.abs(r.s-item.s)<1.25&&Math.abs(r.lat-LANE_CENTERS[item.lane])<.9&&r.y<1.1){
    item.taken=true;item.collector=r.id;if(item.kind==='coin'){res.coins+=5;res.power=Math.min(100,res.power+4);tell(s,'+5 COINS',.6,r.id);}else{res.balls=Math.min(3,res.balls+1);tell(s,'BALL COLLECTED',.8,r.id);}
   }
   res.power=Math.min(100,res.power+dt*1.6);
  }
  // Small side-to-side separation prevents two bodies sharing an exact lane centre.
  for(const other of s.runners){if(other.id>=r.id||other.finished)continue;if(Math.abs(r.s-other.s)<.55&&Math.abs(r.lat-other.lat)<.45){r.lat=clamp(r.lat+(r.lat>=other.lat?.12:-.12),-4.02,4.02);}}
  const state:AthleteAnimState=r.fall>0?'fall':r.roll>0?'roll':r.push>0?'push':r.y>0?'jump':r.slow>0?'stumble':oldY>0?'land':r.speed<3?'accel':'run';
  setAnim(r,state,dt,oldLat);
  if(r.s>=s.spec.distance){r.finished=s.time-dt+clamp((s.spec.distance-r.lastS)/Math.max(1,r.speed),0,dt);r.s=s.spec.distance;}
 }
 for(const shot of s.shots){if(shot.finished)continue;shot.age+=dt;if(shot.age>=shot.duration){shot.finished=true;const target=s.runners[shot.target];if(!target.finished){target.slow=Math.max(target.slow,2.1);tell(s,'DIRECT HIT — RIVAL SLOWED!',1,shot.source);tell(s,'HIT BY A BALL!',1,target.id);}}}
 s.shots=s.shots.filter(q=>!q.finished);
 const p=s.runners[0],humans=s.runners.slice(0,s.humanCount);
 if(humans.every(r=>r.finished)){
  s.done={rank:currentRank(s),time:p.finished,coins:s.coins,clears:s.clears,level:s.spec.level};
  if(s.humanCount>1){
   const winner=humans.reduce((a,b)=>b.finished<a.finished?b:a).id;
   s.done.duel={winner,players:humans.map(r=>({name:r.name,athlete:r.athlete,slot:s.slots[r.id],rank:currentRank(s,r.id),time:r.finished,coins:playerResources(s,r.id)!.coins}))};
   humans.forEach(r=>r.anim.animState=r.id===winner?'victory':'defeat');
  }else p.anim.animState=s.done.rank===1?'victory':'defeat';
 }
}
export function nextObstacle(s:RaceState,id=0){const p=s.runners[id];return s.obstacles.find(o=>o.s>=p.s&&o.lane===p.lane&&o.s-p.s<25);}
