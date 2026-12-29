import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Canvas,useFrame} from '@react-three/fiber';
import {ArrowLeft,ArrowRight,Check,ChevronRight,Coins,Dumbbell,Flame,Flag,Lock,Play,RotateCw,ShoppingBag,Target,Trophy,Users,Zap,UserRound,Footprints,Hand} from 'lucide-react';
import * as THREE from 'three';
import {RiggedAthleteCharacter} from '../components/RiggedAthleteCharacter';
import {useRunnerAssets,prefetchRunner,prefetchRunners,loadRunner,runnerStatus} from '../components/runnerAssets';
import {createRace} from './engine';
import type {AthleteId,RunnerAnimData} from '../types';
import CareerRace,{repairCanvas} from './CareerRace';
import {GEAR,LEVEL_COUNT,MAX_STAT,XP_PER_LEVEL,getLevel,loadCareer,storeCareer,stats,statLevel,purchase,train,recordRace,type CareerSave,type RaceResult,type Outfit,type Stat,type GearSlot} from './progression';
import {ATHLETE_IDS,athleteName,defaultOutfit} from './athletes';
import './career.css';

type Tab='race'|'athletes'|'training'|'shop';
const hazards={hurdle:'Hurdles',roll:'Roll bars',fire:'Fire lanes',trap:'Traps'};
const ordinal=(n:number)=>n===1?'1st':n===2?'2nd':n===3?'3rd':n+'th';
const clock=(s:number)=>Math.floor(s/60)+':'+(s%60).toFixed(1).padStart(4,'0');
const palette:Record<keyof Outfit,string[]>={
 skin:['#e5b991','#d6a279','#bf8965','#9a623e','#70442d','#4c3027'],
 hair:['#5b412a','#2f375e','#252228','#aa6b31','#8d4fb0','#e5ba63'],
 shirt:['#2d3c44','#f87935','#e43d42','#2aa8a2','#345fd8','#f3cf4e','#7e51c3','#ece9e4'],
 pants:['#35424b','#812d40','#1d2430','#3a6f81','#5d4d9b','#b3ac96'],
 shoes:['#35484f','#4d567c','#2dd4bf','#fb923c','#f3cf4e','#ededed'],
};
function PreviewSpin({athlete,outfit,animation}:{athlete:AthleteId;outfit:Outfit;animation:RunnerAnimData['animState']}){
 const group=useRef<THREE.Group>(null);const anim=useRef<RunnerAnimData>({animState:'idle',stateTime:0,speedRatio:1,lateralLean:0,pushDir:1,y:0,vy:0,surging:false});
 useFrame(({clock},dt)=>{if(anim.current.animState!==animation){anim.current.animState=animation;anim.current.stateTime=0;}else anim.current.stateTime+=dt;
  if(group.current)group.current.rotation.y=animation==='idle'?Math.PI+.35*Math.sin(clock.elapsedTime*.65):Math.PI+.5;});
 return <group ref={group}><RiggedAthleteCharacter athlete={athlete} animRef={anim} castShadow={false} outfit={outfit}/></group>;
}
class PreviewBoundary extends React.Component<{children:React.ReactNode},{failed:boolean}>{state={failed:false};static getDerivedStateFromError(){return {failed:true};}render(){return this.state.failed?<div className="hr-preview-fallback">3D preview unavailable</div>:this.props.children;}}
function AthletePreview({athlete,outfit,animation='idle'}:{athlete:AthleteId;outfit:Outfit;animation?:RunnerAnimData['animState']}){
 const wrap=useRef<HTMLDivElement>(null);
 const assets=useRunnerAssets([athlete]);
 return <div className="hr-athlete-preview" ref={wrap} data-athlete={athlete} data-model-state={assets.ready?'ready':assets.failed?'error':'loading'}><PreviewBoundary><Canvas camera={{position:[0,1.12,3.5],fov:39,near:.1,far:15}} dpr={[1,1.2]} gl={{antialias:false,alpha:true,powerPreference:'default'}} onCreated={({gl,camera})=>{repairCanvas(gl,wrap.current);camera.lookAt(0,.98,0);gl.toneMapping=THREE.ACESFilmicToneMapping;gl.toneMappingExposure=1.12;}}>
  <ambientLight intensity={1.5}/><directionalLight position={[2,4,4]} intensity={2.4}/><directionalLight position={[-3,2,-2]} intensity={1.1} color="#ffd9b4"/><PreviewSpin athlete={athlete} outfit={outfit} animation={animation}/>
  <mesh rotation={[-Math.PI/2,0,0]} position={[0,-.015,0]}><circleGeometry args={[.72,40]}/><meshStandardMaterial color="#374151" roughness={.7}/></mesh>
 </Canvas></PreviewBoundary>{!assets.ready&&<div className="hr-athlete-loading" role="status" aria-live="polite"><img src={new URL('portraits/'+athlete+'.png',document.baseURI).href} alt={athleteName(athlete)}/><span>{assets.failed?'Could not load the 3D model':'Loading '+athleteName(athlete)+'…'}</span>{assets.failed?<button className="hr-secondary" onClick={assets.retry}>Retry</button>:<i className="hr-model-spinner"/>}</div>}<div className="hr-preview-caption">{athleteName(athlete)}</div></div>;
}
function StatBar({label,value,xp,bonus}:{label:string;value:number;xp:number;bonus:number}){
 return <div className="hr-stat"><div><span>{label}</span><b>LV {value}{bonus>0&&<small> +{bonus}</small>}</b></div><div className="hr-stat-track"><i style={{width:(value===MAX_STAT?100:(xp%XP_PER_LEVEL))+'%'}}/></div><small>{value===MAX_STAT?'MAX LEVEL':(xp%XP_PER_LEVEL)+' / '+XP_PER_LEVEL+' XP'}</small></div>;
}
function StatPanel({save}:{save:CareerSave}){
 const a=save.athletes[save.selected],st=stats(save);
 return <div className="hr-stat-grid"><StatBar label="Speed" value={st.speed} xp={a.speedXp} bonus={st.speedBonus}/><StatBar label="Strength" value={st.strength} xp={a.strengthXp} bonus={st.strengthBonus}/></div>;
}
function TrainingDrill({save,stat,onCancel,onComplete}:{save:CareerSave;stat:Stat;onCancel:()=>void;onComplete:(hits:number,attempts:number)=>void}){
 const [attempts,setAttempts]=useState(0),[hits,setHits]=useState(0),[feedback,setFeedback]=useState(''),[animation,setAnimation]=useState<RunnerAnimData['animState']>('idle');
 const meter=useRef<HTMLDivElement>(null),position=useRef(0),start=useRef(performance.now()),last=useRef(-1000),timer=useRef<number|null>(null),done=useRef(false);
 const athlete=save.selected;
 const model=useRunnerAssets([athlete]);
 useEffect(()=>{let raf=0;const tick=(now:number)=>{const period=stat==='speed'?1300:1750;const frac=((now-start.current)%period)/period;position.current=frac<.5?frac*2:2-frac*2;if(meter.current)meter.current.style.left=(position.current*100)+'%';raf=requestAnimationFrame(tick);};raf=requestAnimationFrame(tick);return()=>{cancelAnimationFrame(raf);if(timer.current!==null)window.clearTimeout(timer.current);};},[stat]);
 const rep=()=>{if(done.current||performance.now()-last.current<380)return;last.current=performance.now();const success=position.current>=.33&&position.current<=.68;const a=attempts+1,h=hits+(success?1:0);setAttempts(a);setHits(h);setFeedback(success?'PERFECT REP!':'KEEP PRACTISING');setAnimation(stat==='speed'?'run':'push');if(timer.current!==null)clearTimeout(timer.current);timer.current=window.setTimeout(()=>setAnimation('idle'),420);if(a>=8){done.current=true;onComplete(h,a);}};
 return <div className="hr-training-active">
  <button className="hr-text-button" onClick={onCancel}><ArrowLeft size={16}/> Training ground</button>
  <div className="hr-drill-grid"><AthletePreview athlete={athlete} outfit={save.athletes[athlete].outfit} animation={animation}/>
   <div className="hr-panel hr-drill"><h2>{stat==='speed'?'Sprint drill':'Strength drill'}</h2><p>Tap when the marker enters the green zone.</p><div className="hr-rep-row">{Array.from({length:8},(_,i)=><i key={i} className={i<attempts?'hr-rep-done':''}/>)}</div><div className="hr-timing"><div className="hr-timing-zone"/><div className="hr-timing-marker" ref={meter}/></div><div className="hr-drill-feedback">{feedback||'Ready'}</div><div className="hr-flex"><b>{attempts}/8 reps</b><b>{hits} perfect</b></div><button className="hr-primary" disabled={!model.ready} onClick={rep}>{stat==='speed'?<Zap size={20}/>:<Dumbbell size={20}/>} {stat==='speed'?'SPRINT':'POWER REP'}</button></div>
  </div>
 </div>;
}
function RaceMenu({save,selected,setSelected,onStart}:{save:CareerSave;selected:number;setSelected:(v:number)=>void;onStart:()=>void}){
 const level=getLevel(selected),st=stats(save);
 return <div className="hr-race-menu">
  <div className="hr-level-hero hr-panel">
   <div className="hr-level-heading"><div><div className="hr-eyebrow">LEVEL {selected} / {LEVEL_COUNT}</div><h1>{level.name}</h1></div><Flag size={32}/></div>
   <div className="hr-race-facts"><div><b>{level.distance}m</b><span>Distance</span></div><div><b>{level.opponents}</b><span>AI rivals</span></div><div><b>{level.reward}</b><span>Win coins</span></div></div>
   <div className="hr-hazards">{level.hazards.map(h=><span className={'hr-hazard hr-hazard-'+h} key={h}>{h==='fire'?<Flame size={14}/>:h==='roll'?<RotateCw size={14}/>:h==='trap'?<Target size={14}/>:<Flag size={14}/>} {hazards[h]}</span>)}</div>
   <div className="hr-race-req"><span>Rival strength <b>{level.aiStrength}</b></span><span>Your strength <b>{st.pushStrength}</b></span></div>
   <button className="hr-primary hr-race-start" disabled={selected>save.unlocked} onClick={onStart}><Play size={20} fill="currentColor"/> {selected>save.unlocked?'LOCKED':'START RACE'} <ChevronRight size={19}/></button>
  </div>
  <div className="hr-panel hr-level-picker"><div className="hr-section-title"><h2>Race levels</h2><span>{Object.values(save.results).filter(r=>r.rank===1).length}/{LEVEL_COUNT} won</span></div><div className="hr-level-grid">{Array.from({length:LEVEL_COUNT},(_,i)=>{const n=i+1,locked=n>save.unlocked,won=save.results[n]?.rank===1;return <button key={n} disabled={locked} aria-label={'Level '+n+(locked?' locked':won?' completed':'')} className={'hr-level-tile '+(selected===n?'hr-selected ':'')+(won?'hr-won':'')} onClick={()=>setSelected(n)}><span>{n}</span>{locked?<Lock size={12}/>:won?<Check size={13}/>:<span className="hr-level-dot"/>}</button>;})}</div></div>
 </div>;
}
function AthletesMenu({save,update}:{save:CareerSave;update:(fn:(s:CareerSave)=>CareerSave)=>void}){
 const id=save.selected,a=save.athletes[id];
 return <div className="hr-athlete-grid"><div className="hr-panel hr-athlete-card"><div className="hr-section-title hr-roster-heading"><h2>Select athlete</h2><span>8 runners</span></div><div className="hr-athlete-tabs hr-roster-grid">{ATHLETE_IDS.map(k=><button key={k} type="button" aria-label={'Select '+athleteName(k)} aria-pressed={id===k} className={id===k?'hr-selected':''} onClick={()=>update(s=>({...s,selected:k}))}><img src={new URL('portraits/'+k+'.png',document.baseURI).href} alt=""/><span>{athleteName(k)}</span>{id===k&&<Check className="hr-roster-check" size={15}/>}</button>)}</div><AthletePreview athlete={id} outfit={a.outfit}/><StatPanel save={save}/></div>
 <div className="hr-panel hr-customize"><h2>Customize {athleteName(id)}</h2><div className="hr-color-groups">{(Object.keys(palette) as (keyof Outfit)[]).map(k=><div key={k} className="hr-color-row"><strong>{k==='shirt'?'Jersey':k==='pants'?'Legwear':k==='shoes'?'Shoe color':k==='skin'?'Skin tone':'Hair'}</strong><div className="hr-swatches">{[...new Set([defaultOutfit(id)[k],...palette[k]])].map(color=><button key={color} type="button" title={color} aria-label={k+' '+color} style={{background:color}} className={a.outfit[k]===color?'hr-swatch hr-swatch-active':'hr-swatch'} onClick={()=>update(s=>({...s,athletes:{...s.athletes,[id]:{...s.athletes[id],outfit:{...s.athletes[id].outfit,[k]:color}}}}))}>{a.outfit[k]===color&&<Check size={15}/>}</button>)}</div></div>)}</div><label className="hr-name-label">Runner name<input maxLength={20} placeholder={athleteName(id)} value={save.name} onChange={e=>update(s=>({...s,name:e.target.value.slice(0,20)}))}/></label></div></div>;
}
function TrainingMenu({save,onTrain}:{save:CareerSave;onTrain:(stat:Stat)=>void}){
 const a=save.athletes[save.selected],st=stats(save);
 return <div className="hr-training-menu"><div className="hr-panel"><div className="hr-section-title"><h2>{athleteName(save.selected)}'s training ground</h2><Dumbbell size={24}/></div><StatPanel save={save}/></div><div className="hr-training-cards">{(['speed','strength'] as Stat[]).map(stat=><div className="hr-panel hr-training-card" key={stat}>{stat==='speed'?<Zap size={34}/>:<Dumbbell size={34}/>}<h2>{stat==='speed'?'Sprint drill':'Strength drill'}</h2><p>{stat==='speed'?'Improve your top running speed.':'Build power to shove stronger rivals.'}</p><div className="hr-training-reward"><b>+ up to 100 XP</b><span>8 timed reps</span></div><button className="hr-primary" disabled={(stat==='speed'?st.speed:st.strength)===MAX_STAT} onClick={()=>onTrain(stat)}>{(stat==='speed'?st.speed:st.strength)===MAX_STAT?'MAX LEVEL':'TRAIN '+stat.toUpperCase()} <ChevronRight size={17}/></button></div>)}</div></div>;
}
function ShopMenu({save,update}:{save:CareerSave;update:(fn:(s:CareerSave)=>CareerSave)=>void}){
 const [slot,setSlot]=useState<GearSlot>('shoes');const a=save.athletes[save.selected];
 return <div className="hr-shop"><div className="hr-section-title"><h2>Gear shop</h2><span>Equipping {athleteName(save.selected)}</span></div><div className="hr-shop-tabs"><button className={slot==='shoes'?'hr-selected':''} onClick={()=>setSlot('shoes')}><Footprints size={18}/> Running shoes</button><button className={slot==='gloves'?'hr-selected':''} onClick={()=>setSlot('gloves')}><Hand size={18}/> Strength gear</button></div><div className="hr-shop-grid">{GEAR.filter(g=>g.slot===slot).map(g=>{const owned=save.owned.includes(g.id),equipped=a.equipped[slot]===g.id;return <div className="hr-panel hr-gear-card" key={g.id}><div className="hr-gear-icon" style={{color:g.color}}>{slot==='shoes'?<Footprints size={42}/>:<Hand size={42}/>}</div><div><h3>{g.name}</h3><p>{g.description}</p><b className="hr-gear-bonus">{slot==='shoes'?'+'+g.speed+' m/s':'+'+g.strength+' strength'}</b></div><button className={equipped?'hr-secondary':'hr-primary'} disabled={equipped||(!owned&&save.coins<g.cost)} onClick={()=>update(s=>purchase(s,g.id))}>{equipped?<><Check size={15}/> Equipped</>:owned?'Equip':<><Coins size={16}/>{g.cost} · Buy</>}</button></div>;})}</div></div>;
}
export default function CareerApp({onMultiplayer}:{onMultiplayer:()=>void}){
 const [save,setSave]=useState<CareerSave>(loadCareer),[tab,setTab]=useState<Tab>('race'),[selected,setSelected]=useState(()=>loadCareer().unlocked),[playing,setPlaying]=useState(false),[drill,setDrill]=useState<Stat|null>(null),[report,setReport]=useState<{stat:Stat;hits:number;xp:number}|null>(null),[result,setResult]=useState<{data:RaceResult;reward:number;unlocked:boolean}|null>(null),[storageOK,setStorageOK]=useState(true);
 const done=useRef(false);
 useEffect(()=>{setStorageOK(storeCareer(save));},[save]);
 // Start fetching the selected competitor and chosen level's rivals while
 // the player is in the menu. No need to download every asset on first visit.
 useEffect(()=>{
  prefetchRunner(save.selected);
  prefetchRunners(createRace(save,selected).runners.map(r=>r.athlete));
 },[save.selected,selected]);
 // In the roster, warm the remaining models one at a time after the selected
 // athlete is ready. Stop background prefetch when the user leaves the tab.
 useEffect(()=>{
  if(tab!=='athletes'||(navigator as any).connection?.saveData)return;
  let stopped=false;
  const warm=async()=>{
   await loadRunner(save.selected).catch(()=>{});
   for(const id of ATHLETE_IDS){
    if(stopped)return;
    if(runnerStatus(id)==='idle')await loadRunner(id).catch(()=>{});
   }
  };
  void warm();return()=>{stopped=true;};
 },[tab,save.selected]);

 const update=(fn:(s:CareerSave)=>CareerSave)=>setSave(fn);
 const start=(level=selected)=>{if(level>save.unlocked)return;setSelected(level);setResult(null);done.current=false;setPlaying(true);};
 const finish=(r:RaceResult)=>{if(done.current)return;done.current=true;const payout=recordRace(save,r);setSave(payout.save);setResult({data:r,reward:payout.reward,unlocked:payout.unlocked});setPlaying(false);};
 const finishTraining=(hits:number,attempts:number)=>{if(!drill)return;const next=train(save,save.selected,drill,hits,attempts);const k=drill==='speed'?'speedXp':'strengthXp';setReport({stat:drill,hits,xp:next.athletes[save.selected][k]-save.athletes[save.selected][k]});setSave(next);setDrill(null);};
 if(playing)return <CareerRace key={selected} save={save} level={selected} onDone={finish} onExit={()=>setPlaying(false)}/>;
 return <div className="hr-career">
  <header className="hr-header"><div className="hr-brand"><div className="hr-brand-icon"><Flag size={24}/></div><div><b>HURDLE <span>RIVALS</span></b><small>CAREER</small></div></div><div className="hr-header-tools"><button className="hr-multiplayer" aria-label="Multiplayer" onClick={onMultiplayer}><Users size={16}/><span>Multiplayer</span></button><div className="hr-coin-balance" aria-label={save.coins+' coins'}><Coins size={20}/><b>{save.coins.toLocaleString()}</b></div></div></header>
  <nav className="hr-nav">{([{id:'race',label:'Race',icon:Flag},{id:'athletes',label:'Athletes',icon:UserRound},{id:'training',label:'Training',icon:Dumbbell},{id:'shop',label:'Shop',icon:ShoppingBag}] as const).map(n=><button key={n.id} aria-label={n.label} className={tab===n.id?'hr-nav-current':''} onClick={()=>{setTab(n.id);setDrill(null);setResult(null);}}><n.icon size={20}/><span>{n.label}</span></button>)}</nav>
  <main className="hr-main" key={tab}>
   {!storageOK&&<div className="hr-warning">Browser storage unavailable. Your progress may not persist.</div>}
   {result?<div className="hr-result hr-panel"><div className="hr-result-icon"><Trophy size={46}/></div><h1>{result.data.rank===1?'Race won!':ordinal(result.data.rank)+' place'}</h1><p>Level {result.data.level} · {clock(result.data.time)}</p><div className="hr-race-facts"><div><b>+{result.reward}</b><span>Coins earned</span></div><div><b>{result.data.clears}</b><span>Clean clears</span></div><div><b>{result.data.rank}</b><span>Final rank</span></div></div>{result.unlocked&&<div className="hr-unlocked"><Check size={17}/> Level {result.data.level+1} unlocked</div>}<button className="hr-primary" onClick={()=>start(result.unlocked?result.data.level+1:result.data.level)}>{result.unlocked?'NEXT LEVEL':'RETRY RACE'}<ChevronRight size={19}/></button><button className="hr-secondary" onClick={()=>{setResult(null);setSelected(save.unlocked);}}>Back to career</button></div>:tab==='race'?<RaceMenu save={save} selected={selected} setSelected={setSelected} onStart={()=>start()}/>:tab==='athletes'?<AthletesMenu save={save} update={update}/>:tab==='training'?(drill?<TrainingDrill key={drill} save={save} stat={drill} onCancel={()=>setDrill(null)} onComplete={finishTraining}/>:<TrainingMenu save={save} onTrain={s=>{setReport(null);setDrill(s);}}/>):<ShopMenu save={save} update={update}/>}
   {report&&tab==='training'&&!drill&&<div className="hr-overlay"><div className="hr-modal" role="dialog"><div className="hr-result-icon"><Dumbbell size={36}/></div><h2>Training complete</h2><p>{report.hits} perfect reps out of 8</p><h2 className="hr-xp-award">+{report.xp} {report.stat.toUpperCase()} XP</h2><button className="hr-primary" onClick={()=>setReport(null)}>Continue</button></div></div>}
  </main>
 </div>;
}
