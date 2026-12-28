import type {AthleteId} from '../types';

export type Stat = 'speed' | 'strength';
export type GearSlot = 'shoes' | 'gloves';
export type Outfit = {skin: string; hair: string; shirt: string; pants: string; shoes: string};
export type AthleteProgress = {speedXp: number; strengthXp: number; outfit: Outfit; equipped: Record<GearSlot,string>};
export type CareerSave = {version: 1; name: string; selected: AthleteId; coins: number; unlocked: number; owned: string[]; athletes: Record<AthleteId,AthleteProgress>; results: Record<number,{rank:number;time:number}>};
export type Gear = {id:string; name:string; slot:GearSlot; cost:number; speed:number; strength:number; color:string; description:string};
export const LEVEL_COUNT=30;
export const MAX_STAT=10;
export const XP_PER_LEVEL=100;
export const SAVE_KEY='hurdle-rivals-career-v1';
export const GEAR: Gear[]=[
 {id:'starter-shoes',name:'Track Basics',slot:'shoes',cost:0,speed:0,strength:0,color:'#243045',description:'Standard running shoes'},
 {id:'tempo-shoes',name:'Tempo Trainers',slot:'shoes',cost:180,speed:0.8,strength:0,color:'#2dd4bf',description:'Lightweight trainers'},
 {id:'velocity-shoes',name:'Velocity Spikes',slot:'shoes',cost:420,speed:1.6,strength:0,color:'#fb923c',description:'Competition-grade spikes'},
 {id:'elite-shoes',name:'Apex Racers',slot:'shoes',cost:850,speed:2.6,strength:0,color:'#facc15',description:'Elite sprint kit'},
 {id:'starter-gloves',name:'Basic Wraps',slot:'gloves',cost:0,speed:0,strength:0,color:'#ffffff',description:'Standard training wraps'},
 {id:'grip-gloves',name:'Grip Wraps',slot:'gloves',cost:160,speed:0,strength:1,color:'#22c55e',description:'Improved grip for shoves'},
 {id:'power-gloves',name:'Power Gauntlets',slot:'gloves',cost:390,speed:0,strength:2,color:'#ef4444',description:'Reinforced sports gloves'},
 {id:'elite-gloves',name:'Champion Guards',slot:'gloves',cost:760,speed:0,strength:3,color:'#facc15',description:'Maximum competitive grip'},
];
const defaults:Record<AthleteId,Outfit>={
 john:{skin:'#d6a279',hair:'#5b412a',shirt:'#2d3c44',pants:'#35424b',shoes:'#35484f'},
 mary:{skin:'#bf8965',hair:'#2f375e',shirt:'#f87935',pants:'#812d40',shoes:'#4d567c'},
};
const defaultAthlete=(id:AthleteId):AthleteProgress=>({speedXp:0,strengthXp:0,outfit:{...defaults[id]},equipped:{shoes:'starter-shoes',gloves:'starter-gloves'}});
export const newSave=():CareerSave=>({version:1,name:'',selected:'john',coins:120,unlocked:1,owned:['starter-shoes','starter-gloves'],athletes:{john:defaultAthlete('john'),mary:defaultAthlete('mary')},results:{}});
const int=(x:unknown,min:number,max:number,fallback:number)=>typeof x==='number'&&Number.isFinite(x)?Math.max(min,Math.min(max,Math.floor(x))):fallback;
const validColor=(v:unknown)=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
export function loadCareer():CareerSave{
 const base=newSave();
 try{
  const raw=JSON.parse(localStorage.getItem(SAVE_KEY)||'null');
  if(!raw||raw.version!==1)return base;
  base.name=typeof raw.name==='string'?raw.name.slice(0,20):'';
  base.selected=raw.selected==='mary'?'mary':'john';
  base.coins=int(raw.coins,0,999999,120);
  base.unlocked=int(raw.unlocked,1,LEVEL_COUNT,1);
  if(Array.isArray(raw.owned))base.owned=[...new Set([...base.owned,...raw.owned.filter((id:unknown)=>GEAR.some(g=>g.id===id))])];
  for(const id of ['john','mary'] as AthleteId[]){
   const a=raw.athletes?.[id];if(!a)continue;
   const dest=base.athletes[id];dest.speedXp=int(a.speedXp,0,(MAX_STAT-1)*XP_PER_LEVEL,0);dest.strengthXp=int(a.strengthXp,0,(MAX_STAT-1)*XP_PER_LEVEL,0);
   for(const k of Object.keys(dest.outfit) as (keyof Outfit)[])if(validColor(a.outfit?.[k]))dest.outfit[k]=a.outfit[k];
   for(const slot of ['shoes','gloves'] as GearSlot[])if(base.owned.includes(a.equipped?.[slot])&&GEAR.some(g=>g.id===a.equipped[slot]&&g.slot===slot))dest.equipped[slot]=a.equipped[slot];
  }
  for(let n=1;n<=LEVEL_COUNT;n++){const r=raw.results?.[n];if(r&&Number.isFinite(r.time)&&r.time>0)base.results[n]={rank:int(r.rank,1,8,8),time:r.time};}
 }catch{}
 return base;
}
export function storeCareer(save:CareerSave){try{localStorage.setItem(SAVE_KEY,JSON.stringify(save));return true;}catch{return false;}}
export const statLevel=(xp:number)=>Math.min(MAX_STAT,1+Math.floor(xp/XP_PER_LEVEL));
export function stats(save:CareerSave, id:AthleteId=save.selected){
 const a=save.athletes[id], gear=Object.values(a.equipped).map(id=>GEAR.find(g=>g.id===id)).filter(Boolean) as Gear[];
 const speed=statLevel(a.speedXp),strength=statLevel(a.strengthXp);
 const speedBonus=gear.reduce((v,g)=>v+g.speed,0),strengthBonus=gear.reduce((v,g)=>v+g.strength,0);
 return {speed,strength,speedBonus,strengthBonus,maxSpeed:16.2+(speed-1)*0.67+speedBonus,pushStrength:strength+strengthBonus};
}
export function purchase(save:CareerSave,id:string):CareerSave{
 const gear=GEAR.find(g=>g.id===id);if(!gear)return save;
 const already=save.owned.includes(id);if(!already&&save.coins<gear.cost)return save;
 return {...save,coins:save.coins-(already?0:gear.cost),owned:already?save.owned:[...save.owned,id],athletes:{...save.athletes,[save.selected]:{...save.athletes[save.selected],outfit:gear.slot==='shoes'&&gear.cost>0?{...save.athletes[save.selected].outfit,shoes:gear.color}:save.athletes[save.selected].outfit,equipped:{...save.athletes[save.selected].equipped,[gear.slot]:id}}}};
}
export function train(save:CareerSave,id:AthleteId,stat:Stat,hits:number,attempts:number):CareerSave{
 const k=stat==='speed'?'speedXp':'strengthXp';
 const xp=Math.max(0,Math.min(100,Math.round(hits*12+(hits===attempts&&attempts===8?4:0))));
 const a=save.athletes[id];return {...save,athletes:{...save.athletes,[id]:{...a,[k]:Math.min((MAX_STAT-1)*XP_PER_LEVEL,a[k]+xp)}}};
}
export type ObstacleKind='hurdle'|'roll'|'fire'|'trap';
export type LevelSpec={level:number;name:string;distance:number;opponents:number;aiSpeed:number;aiStrength:number;rows:number;hazards:ObstacleKind[];reward:number};
const chapterNames=['Rookie Trials','Low Clearance','Fire Circuit','Trap Run','Rival League','Elite Circuit','Grand Finals'];
export function getLevel(n:number):LevelSpec{
 const level=Math.max(1,Math.min(LEVEL_COUNT,Math.floor(n)));
 const hazards:ObstacleKind[]=['hurdle'];if(level>=4)hazards.push('roll');if(level>=7)hazards.push('fire');if(level>=10)hazards.push('trap');
 const chap=level<4?0:level<7?1:level<10?2:level<14?3:level<20?4:level<26?5:6;
 return {level,name:chapterNames[chap],distance:100+(level-1)*10,opponents:Math.min(7,1+Math.floor((level-1)/4.8)),aiSpeed:14.1+(level-1)*0.295,aiStrength:Math.min(12,1+Math.floor((level-1)/3)),rows:4+Math.floor((level-1)*0.62),hazards,reward:100+level*15};
}
export type RaceResult={rank:number;time:number;coins:number;clears:number;level:number;duel?:{winner:0|1;players:[{name:string;rank:number;time:number;coins:number},{name:string;rank:number;time:number;coins:number}]}};
export function recordRace(save:CareerSave,result:RaceResult):{save:CareerSave;reward:number;unlocked:boolean}{
 const spec=getLevel(result.level),won=result.rank===1,first=won&&(!save.results[result.level]||save.results[result.level].rank!==1);
 const reward=Math.max(0,Math.round((won?(first?spec.reward:spec.reward*.38):Math.max(12,Math.round(spec.reward*.16)))+result.coins+Math.min(60,result.clears*4)));
 const prev=save.results[result.level];const best=!prev||result.rank<prev.rank||(result.rank===prev.rank&&result.time<prev.time);
 const unlocked=won&&result.level===save.unlocked&&save.unlocked<LEVEL_COUNT;
 return {reward,unlocked,save:{...save,coins:Math.min(999999,save.coins+reward),unlocked:unlocked?save.unlocked+1:save.unlocked,results:best?{...save.results,[result.level]:{rank:result.rank,time:result.time}}:save.results}};
}
