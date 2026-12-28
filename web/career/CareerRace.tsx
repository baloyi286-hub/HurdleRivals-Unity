import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Canvas,useFrame} from '@react-three/fiber';
import * as THREE from 'three';
import {ArrowLeft,ArrowRight,ArrowUp,Pause,Play,Zap,Coins,Target,RotateCw,Hand,Flag,ChevronDown} from 'lucide-react';
import {RiggedAthleteCharacter} from '../components/RiggedAthleteCharacter';
import {StadiumEnvironment} from '../components/StadiumEnvironment';
import {createTrackSample,sampleTrack,LANE_CENTERS} from '../trackMath';
import {createRace,currentRank,nextObstacle,playerResources,stepRace,type RaceState,type Action,type Runner,type DuelSetup} from './engine';
import type {CareerSave,RaceResult} from './progression';
import {createRaceGestures} from './gestures';
import {SplitScreenRenderer} from '../SplitScreenRenderer';
import {readPhoneLobby,drainPhoneActions,setTVRaceInput} from '../controllerBridge';

export function repairCanvas(gl:any, wrapper:HTMLElement|null){
 const canvas=gl.domElement as HTMLCanvasElement;
 if(!wrapper)return;
 if(!canvas.isConnected)wrapper.appendChild(canvas);
 canvas.style.display='block';canvas.style.width='100%';canvas.style.height='100%';
 if(canvas.parentElement===wrapper){canvas.style.position='absolute';canvas.style.inset='0';}
}
const hazardNames={hurdle:'JUMP',roll:'ROLL UNDER',fire:'CHANGE LANES',trap:'JUMP / AVOID'};
const rivalColors=['#e0643c','#207a96','#794ddc','#c28b26','#218d70','#ad365e','#476fa5'];

function RaceRunners({race,save,paused}:{race:RaceState;save:CareerSave;paused:boolean}){
 const refs=useRef<Record<number,THREE.Group|null>>({});
 const shadows=useRef<Record<number,THREE.Mesh|null>>({});
 const pose=useMemo(createTrackSample,[]);
 const outfits=useMemo(()=>race.runners.map(r=>{
  if(r.id===0||(race.second&&r.id===1))return save.athletes[r.athlete].outfit;
  return {shirt:rivalColors[(r.id-1)%rivalColors.length],pants:'#243248'};
 }),[race,save]);
 const animRefs=useMemo(()=>race.runners.map(r=>({current:r.anim})),[race]);
 useFrame(()=>{
  for(const r of race.runners){sampleTrack(r.s,r.lat,pose);const group=refs.current[r.id],shadow=shadows.current[r.id];
   if(group){group.position.set(pose.x,r.y,pose.z);group.rotation.y=pose.rotY;}
   if(shadow){shadow.position.set(pose.x,.035,pose.z);shadow.scale.setScalar(Math.max(.6,1-r.y*.18));}
  }
 });
 return <group>{race.runners.map(r=><group key={r.id}>
  <RiggedAthleteCharacter ref={(g:THREE.Group|null)=>{refs.current[r.id]=g;}} athlete={r.athlete} animRef={animRefs[r.id]} castShadow={false} paused={paused} outfit={outfits[r.id]} isPlayer={r.id===0}/>
  <mesh ref={(g:THREE.Mesh|null)=>{shadows.current[r.id]=g;}} rotation={[-Math.PI/2,0,0]}>
   <circleGeometry args={[.48,18]}/><meshBasicMaterial color="#20252c" transparent opacity={.32} depthWrite={false}/>
  </mesh>
 </group>)}</group>;
}

type Part={x:number;y:number;z:number;sx:number;sy:number;sz:number;ry?:number;shape:'box'|'cone'|'sphere';color:string;emissive?:boolean};
const part=(x:number,y:number,z:number,sx:number,sy:number,sz:number,color:string,shape:Part['shape']='box',emissive=false):Part=>({x,y,z,sx,sy,sz,color,shape,emissive});
function obstacleParts(kind:string):Part[]{
 if(kind==='hurdle')return [part(-.94,.51,0,.085,1.02,.12,'#f5f7fa'),part(.94,.51,0,.085,1.02,.12,'#f5f7fa'),part(0,1.02,0,2.07,.15,.13,'#ffffff'),...[-.77,-.25,.27,.79].map(x=>part(x,1.025,.074,.24,.15,.034,'#ef343c')),part(-.94,.055,.14,.18,.10,.48,'#213a8e'),part(.94,.055,.14,.18,.10,.48,'#213a8e')];
 if(kind==='roll')return [part(-.96,.88,0,.13,1.76,.17,'#7244c7'),part(.96,.88,0,.13,1.76,.17,'#7244c7'),part(0,1.25,0,2.13,.30,.42,'#8e50e9'),part(0,1.27,.225,1.40,.13,.025,'#ddc9ff'),part(0,1.63,0,.64,.18,.30,'#f7e293'),part(0,.05,.12,1.90,.02,.62,'#a888ff')];
 if(kind==='fire')return [part(0,.18,0,2.12,.36,.5,'#47272c'),part(0,.41,0,2.12,.20,.44,'#e64b20'),...[-.76,-.25,.27,.77].flatMap((x,i)=>[part(x,.98,0,.64,1.55+(i%2)*.22,.49,'#ef5627','cone',true),part(x,.78,.08,.37,1.08,.38,'#ffb223','cone',true)])];
 return [part(0,.07,0,2.04,.12,1.6,'#413747'),part(0,.14,0,1.65,.025,1.1,'#2a2432'),...[-.87,.87].map(x=>part(x,.16,0,.18,.04,1.5,'#e2c347')),...[-.54,0,.54].map(x=>part(x,.25,0,.26,.28,.26,'#746278','cone'))];
}
function CourseObjects({race}:{race:RaceState}){
 const batches=useMemo(()=>{
  const groups=new Map<string,{shape:Part['shape'];color:string;emissive:boolean;matrices:any[]}>();
  const root=new THREE.Object3D(),dummy=new THREE.Object3D(),pose=createTrackSample();
  for(const o of race.obstacles){
   sampleTrack(o.s,LANE_CENTERS[o.lane],pose);root.position.set(pose.x,0,pose.z);root.rotation.set(0,pose.rotY,0);root.updateMatrix();
   for(const p of obstacleParts(o.kind)){
    const key=p.shape+'|'+p.color+'|'+!!p.emissive;
    if(!groups.has(key))groups.set(key,{shape:p.shape,color:p.color,emissive:!!p.emissive,matrices:[]});
    dummy.position.set(p.x,p.y,p.z);dummy.rotation.set(0,p.ry??0,0);dummy.scale.set(p.sx,p.sy,p.sz);dummy.updateMatrix();groups.get(key)!.matrices.push(new THREE.Matrix4().multiplyMatrices(root.matrix,dummy.matrix));
   }
  }
  return Array.from(groups.values()).map(g=>{
   const geometry=g.shape==='cone'?new THREE.ConeGeometry(.5,1,6):g.shape==='sphere'?new THREE.SphereGeometry(.5,10,8):new THREE.BoxGeometry(1,1,1);
   const material=new THREE.MeshStandardMaterial({color:g.color,roughness:.58,emissive:g.emissive?g.color:'#000000',emissiveIntensity:g.emissive?.45:0});
   const mesh=new THREE.InstancedMesh(geometry,material,g.matrices.length);g.matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();return mesh;
  });
 },[race]);
 useEffect(()=>()=>batches.forEach(m=>{m.geometry.dispose();m.material.dispose();m.dispose?.();}),[batches]);
 const pickups=useRef<Record<number,THREE.Group|null>>({});
 const pickupPoses=useMemo(()=>race.pickups.map(i=>{const p=createTrackSample();sampleTrack(i.s,LANE_CENTERS[i.lane],p);return p;}),[race]);
 useFrame(({clock})=>{const t=clock.elapsedTime;for(const i of race.pickups){const g=pickups.current[i.id];if(g){g.visible=!i.taken;g.position.y=.75+Math.sin(t*4+i.id)*.09;g.rotation.y=t*1.8;}}});
 return <group>{batches.map((mesh,i)=><primitive key={i} object={mesh} dispose={null}/>)}{race.pickups.map((i,n)=><group key={i.id} ref={(g:THREE.Group|null)=>{pickups.current[i.id]=g;}} position={[pickupPoses[n].x,.75,pickupPoses[n].z]}>
  {i.kind==='coin'?<mesh rotation={[Math.PI/2,0,0]}><cylinderGeometry args={[.24,.24,.11,16]}/><meshStandardMaterial color="#facc15" emissive="#a45e09" emissiveIntensity={.45} metalness={.45} roughness={.28}/></mesh>:<mesh><sphereGeometry args={[.25,12,10]}/><meshStandardMaterial color="#31ddf7" emissive="#148cae" emissiveIntensity={.5}/></mesh>}
  <mesh rotation={[Math.PI/2,0,0]}><torusGeometry args={[.34,.027,6,16]}/><meshBasicMaterial color={i.kind==='coin'?'#fff1b7':'#b4f9ff'}/></mesh>
 </group>)}</group>;
}
function Projectiles({race}:{race:RaceState}){
 const refs=useRef<(THREE.Mesh|null)[]>([]),pose=useMemo(createTrackSample,[]);
 useFrame(()=>{for(let i=0;i<refs.current.length;i++){const mesh=refs.current[i],shot=race.shots[i];if(!mesh)continue;mesh.visible=!!shot;if(!shot)continue;const r=race.runners[shot.target],t=Math.min(1,shot.age/shot.duration);sampleTrack(shot.fromS+(r.s-shot.fromS)*t,shot.fromLat+(r.lat-shot.fromLat)*t,pose);mesh.position.set(pose.x,1.15+Math.sin(Math.PI*t)*.85,pose.z);}});
 return <group>{[0,1,2,3].map(i=><mesh visible={false} key={i} ref={(m:THREE.Mesh|null)=>{refs.current[i]=m;}}><sphereGeometry args={[.20,12,10]}/><meshStandardMaterial color="#22d3ee" emissive="#1aa5bc" emissiveIntensity={.5}/></mesh>)}</group>;
}
type Hud={rank:number;progress:number;countdown:number;time:number;balls:number;coins:number;power:number;message:string;next:string;nextDistance:number;speed:number;opponents:{name:string;progress:number;id:number}[]};
function snapshot(race:RaceState,id=0):Hud{const p=race.runners[id],n=nextObstacle(race,id),res=playerResources(race,id)!;return {rank:currentRank(race,id),progress:p.s/race.spec.distance,countdown:Math.ceil(race.countdown),time:race.time,balls:res.balls,coins:res.coins,power:res.power,message:res.calloutTime>0?res.callout:'',next:n?hazardNames[n.kind]:'',nextDistance:n?Math.round(n.s-p.s):0,speed:Math.round(p.speed*3.6),opponents:race.runners.filter(r=>r.id!==id).map(r=>({name:r.name,progress:Math.max(0,r.s/race.spec.distance),id:r.id}))};}
function RaceWorld({race,save,paused,queue,onHud,onDone}:{race:RaceState;save:CareerSave;paused:boolean;queue:React.MutableRefObject<Action[]>;onHud:(h:Hud,h2:Hud|null)=>void;onDone:(r:RaceResult)=>void}){
 const excitement=useRef(.3),pose=useMemo(createTrackSample,[]),ahead=useMemo(createTrackSample,[]),desired=useMemo(()=>new THREE.Vector3(),[]),look=useMemo(()=>new THREE.Vector3(),[]);
 const hudAccum=useRef(0),finished=useRef(false),cameraReady=useRef([false,false]),rivalCamera=useRef<THREE.PerspectiveCamera|null>(null),pollAccum=useRef(.05);
 const valid=(a:unknown):a is Action=>typeof a==='string'&&['left','right','jump','roll','push','throw','boost'].includes(a);
 useFrame(({camera,size},delta)=>{
  if(!paused&&!race.done){
   let remain=Math.min(delta,.15),actions=queue.current.splice(0),second:Action[]=[];
   pollAccum.current+=delta;
   if(race.second&&pollAccum.current>=.035){pollAccum.current=0;const phones=drainPhoneActions();actions.push(...(phones['1']||[]).filter(valid));second=(phones['2']||[]).filter(valid);}
   while(remain>.0001){const dt=Math.min(remain,1/60);stepRace(race,dt,actions,second);actions=[];second=[];remain-=dt;}
  }else queue.current.length=0;
  const follow=(id:number,cam:any)=>{
   if(!cam)return;
   const p=race.runners[id];sampleTrack(p.s,p.lat,pose);sampleTrack(p.s+8.5,p.lat*.65,ahead);
   const portrait=size.height>(race.second?size.width/2:size.width),dist=portrait?6.35:4.9;
   desired.set(pose.x-pose.tx*dist,portrait?3.55+p.y*.2:2.83+p.y*.22,pose.z-pose.tz*dist);
   look.set(ahead.x,1.1+p.y*.19,ahead.z);
   if(!cameraReady.current[id]){cam.position.copy(desired);cameraReady.current[id]=true;}else cam.position.lerp(desired,1-Math.exp(-Math.min(delta,.15)*9));cam.lookAt(look);
  };
  follow(0,camera);if(race.second)follow(1,rivalCamera.current);
  hudAccum.current+=delta;if(hudAccum.current>.085){hudAccum.current=0;onHud(snapshot(race),race.second?snapshot(race,1):null);}
  if(race.done&&!finished.current){finished.current=true;onDone(race.done);}
 },-1);
 return <>
  <StadiumEnvironment raceLength={race.spec.distance} excitementRef={excitement} paused={paused} noPhysics/>
  <CourseObjects race={race}/><RaceRunners race={race} save={save} paused={paused}/><Projectiles race={race}/>
  {race.second&&<SplitScreenRenderer rivalCameraRef={rivalCamera}/>}
 </>;
}

class RaceError extends React.Component<{children:React.ReactNode;onExit:()=>void},{failed:boolean}>{
 state={failed:false};static getDerivedStateFromError(){return {failed:true};}
 render(){return this.state.failed?<div className="hr-race-error"><h2>3D renderer unavailable</h2><p>Try reloading in a browser with WebGL enabled.</p><button className="hr-primary" onClick={this.props.onExit}>Back to career</button></div>:this.props.children;}
}
export default function CareerRace({save,level,onDone,onExit,duel}:{save:CareerSave;level:number;onDone:(r:RaceResult)=>void;onExit:()=>void;duel?:DuelSetup}){
 const race=useMemo(()=>createRace(save,level,duel),[level,save,duel]);
 const tv=!!window.AndroidBridge;
 const queue=useRef<Action[]>([]),canvas=useRef<HTMLDivElement>(null);
 const [paused,setPaused]=useState(false),[hud,setHud]=useState(()=>snapshot(race)),[hud2,setHud2]=useState(()=>race.second?snapshot(race,1):null),[confirmExit,setConfirmExit]=useState(false),[connected,setConnected]=useState(true);
 const receiveHud=(a:Hud,b:Hud|null)=>{setHud(a);setHud2(b);};
 const changePause=(next:boolean)=>{
  if(duel&&!next&&!window.AndroidBridge?.setControllerPhase?.('playing')){setConnected(false);return;}
  if(duel&&next)window.AndroidBridge?.setControllerPhase?.('paused');
  setPaused(next);
 };
 useEffect(()=>{if(!tv)return;setTVRaceInput(!paused);return()=>setTVRaceInput(false);},[tv,paused]);
 useEffect(()=>{if(!duel)return;const timer=window.setInterval(()=>{const l=readPhoneLobby(),both=l.players.every(p=>!!p?.connected);setConnected(both);if(!both||l.phase==='paused'){setPaused(true);window.AndroidBridge?.setControllerPhase?.('paused');}},180);return()=>window.clearInterval(timer);},[duel]);
 const push=(a:Action)=>{if(!paused&&!race.done&&race.countdown<=0&&queue.current.length<12)queue.current.push(a);};
 const active=!paused&&hud.countdown===0;
 const inputRef=useRef({push,active});
 inputRef.current={push,active};
 const gestures=useMemo(()=>createRaceGestures(a=>{if(inputRef.current.active)inputRef.current.push(a);}),[race]);
 useEffect(()=>{if(!active)gestures.reset();return ()=>gestures.reset();},[active,gestures]);
 const gestureStart=(e:React.PointerEvent<HTMLDivElement>)=>{
  if(!active||!e.isPrimary||e.button!==0||(e.target instanceof Element&&e.target.closest('button,input,a,[role="dialog"]')))return;
  if(gestures.start(e.pointerId,e.clientX,e.clientY,performance.now())){
   e.preventDefault();
   try{e.currentTarget.setPointerCapture(e.pointerId);}catch{}
  }
 };

 useEffect(()=>{
  const map:Record<string,Action>={ArrowLeft:'left',a:'left',A:'left',ArrowRight:'right',d:'right',D:'right',ArrowUp:'jump',w:'jump',W:'jump',' ':'jump',ArrowDown:'roll',s:'roll',S:'roll',e:'push',E:'push',f:'throw',F:'throw',Shift:'boost'};
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();if(!e.repeat)changePause(!paused);return;}if(paused)return;if(duel)return;const action=tv&&(e.key==='Enter'||e.key==='NumpadEnter')?'boost':map[e.key];if(action){e.preventDefault();if(!e.repeat)push(action);}};
  window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
 },[paused,race]);
 useEffect(()=>{const vis=()=>{if(document.hidden)changePause(true);};document.addEventListener('visibilitychange',vis);return()=>document.removeEventListener('visibilitychange',vis);},[]);
 useEffect(()=>{if(paused)queue.current.length=0;},[paused]);
 const button=(action:Action,label:string,icon:React.ReactNode,extra='')=><button type="button" aria-label={label} className={'hr-control '+extra} onPointerDown={e=>{e.preventDefault();push(action);}} onClick={e=>{if(e.detail===0)push(action);}}>{icon}<span>{label}</span></button>;
 return <div className={'hr-race'+(active?' hr-gestures-active':'')}
  onPointerDown={gestureStart}
  onPointerMove={e=>gestures.move(e.pointerId,e.clientX,e.clientY)}
  onPointerUp={e=>gestures.end(e.pointerId,e.clientX,e.clientY,performance.now())}
  onPointerCancel={e=>gestures.cancel(e.pointerId)}
  onLostPointerCapture={e=>gestures.cancel(e.pointerId)}
  onContextMenu={e=>{if(active&&!(e.target instanceof Element&&e.target.closest('button')))e.preventDefault();}}>
  <div className="hr-race-canvas" ref={canvas}>
   <RaceError onExit={onExit}><Canvas dpr={tv?1:[1,1.2]} shadows={false} camera={{fov:58,near:.1,far:420,position:[44.8,3,41]}} gl={{antialias:false,powerPreference:'default',alpha:false}} onCreated={({gl})=>{repairCanvas(gl,canvas.current);gl.toneMapping=THREE.ACESFilmicToneMapping;gl.toneMappingExposure=1.1;}}>
    <color attach="background" args={['#8ad6ff']}/><fog attach="fog" args={['#b9e5ff',75,230]}/>
    <ambientLight intensity={.72}/><hemisphereLight args={['#edf8ff','#9fc286',1.5]}/><directionalLight position={[40,50,20]} intensity={2}/>
    <RaceWorld race={race} save={save} paused={paused} queue={queue} onHud={receiveHud} onDone={onDone}/>
   </Canvas></RaceError>
  </div>
  {!duel&&<div className="hr-race-top">
    <div className="hr-rank"><b>{hud.rank}<small>/{race.runners.length}</small></b><span>POSITION</span></div>
    <div className="hr-race-progress"><div className="hr-race-meta"><b>LEVEL {level}</b><span>{Math.round(hud.progress*race.spec.distance)} / {race.spec.distance} m</span></div><div className="hr-progress-track"><i style={{width:(hud.progress*100)+'%'}}/>{hud.opponents.map(o=><span title={o.name} key={o.id} style={{left:(o.progress*100)+'%',background:rivalColors[o.id-1]}}/>)}<em style={{left:(Math.max(0,hud.progress)*100)+'%'}}/></div></div>
    <div className="hr-race-currency"><Coins size={18}/>{hud.coins}<Target size={18}/>{hud.balls}</div><button className="hr-icon-button" aria-label="Pause race" onClick={()=>changePause(true)}><Pause size={20}/></button>
  </div>}
  {hud.countdown>0&&<div className="hr-countdown">{hud.countdown}</div>}
  {duel&&hud2&&<><div className="hr-split-line"/><div className="hr-split-huds">{[hud,hud2].map((h,i)=><div className="hr-split-hud" key={i}><div className="hr-split-name"><b>P{i+1} · {race.runners[i].name}</b><strong>{h.rank}/{race.runners.length}</strong></div><div className="hr-race-meta"><span>LEVEL {level} · {Math.round(h.progress*race.spec.distance)} / {race.spec.distance}m</span><span>◎ {h.balls} · ⚡ {Math.floor(h.power)}%</span></div><div className="hr-progress-track"><i style={{width:(h.progress*100)+'%'}}/></div>{h.message&&h.countdown===0&&<div className="hr-split-message">{h.message}</div>}{h.next&&h.countdown===0&&<div className="hr-split-next">{h.next} · {h.nextDistance}m</div>}</div>)}</div></>}
  {!duel&&hud.message&&hud.countdown===0&&<div className="hr-callout">{hud.message}</div>}
  {!duel&&hud.next&&hud.countdown===0&&<div className="hr-next-hazard">{hud.next} <b>{hud.nextDistance} m</b></div>}
  {!duel&&<div className="hr-power"><Zap size={14}/><div><i style={{width:hud.power+'%'}}/></div><b>{Math.floor(hud.power)}%</b></div>}
  {!tv&&<div className="hr-race-controls"><div className="hr-steer">{button('left','Left',<ArrowLeft/>)}{button('right','Right',<ArrowRight/>)}</div><div className="hr-actions">{button('throw','Throw',<Target/>,hud.balls?'hr-active':'hr-muted')}{button('push','Push',<Hand/>)}{button('boost','Boost',<Zap/>,hud.power>=35?'hr-active':'hr-muted')}{button('roll','Roll',<RotateCw/>,'hr-roll')}{button('jump','Jump',<ArrowUp/>,'hr-jump')}</div></div>}
  {tv&&!paused&&<div className="hr-tv-controls-hint">{duel?'PHONE CONTROLLERS · BACK: PAUSE':'↑ JUMP · ↓ ROLL · ← → STEER · OK BOOST · RED PUSH · GREEN THROW · BACK PAUSE'}</div>}
  {paused&&<div className="hr-overlay"><div className="hr-modal" role="dialog" aria-label="Race paused"><h2>{confirmExit?'Leave race?':'Race paused'}</h2><p>{confirmExit?'Progress and pickups in this race will be lost.':'Your race will continue from exactly where you stopped.'}</p>{!confirmExit&&<p className="hr-gesture-help">{duel?(connected?"Both phones connected.":"A phone disconnected. Reconnect to resume."):tv?"D-pad to jump, roll and steer. OK boosts. Red: push. Green: throw. Back pauses.":"Swipe up to jump, down to roll, left or right to steer. Tap to push, double tap to boost. Use Throw to launch a ball."}</p>}{confirmExit?<><button className="hr-primary" onClick={onExit}>Leave race</button><button className="hr-secondary" onClick={()=>setConfirmExit(false)}>Keep playing</button></>:<><button className="hr-primary" disabled={!!duel&&!connected} onClick={()=>changePause(false)}><Play size={18}/> Resume</button><button className="hr-secondary" onClick={()=>setConfirmExit(true)}>Exit to career</button></>}</div></div>}
 </div>;
}
