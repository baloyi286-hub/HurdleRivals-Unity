import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Canvas,useFrame} from '@react-three/fiber';
import * as THREE from 'three';
import {ArrowLeft,ArrowRight,ArrowUp,Pause,Play,Zap,Coins,Disc3,RotateCw,Hand,Flag,ChevronDown} from 'lucide-react';
import {RiggedAthleteCharacter} from '../components/RiggedAthleteCharacter';
import {useRunnerAssets} from '../components/runnerAssets';
import {defaultOutfit,type Outfit} from './athletes';
import {CinematicStadium} from '../components/cinematic/CinematicStadium';
import {CinematicLighting,CinematicPost,RaceParticles} from '../components/cinematic/CinematicLighting';
import {softContactTexture} from '../components/cinematic/materials';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {createTrackSample,sampleTrack,LANE_CENTERS} from '../trackMath';
import {canShove,findShoveTarget,createRace,currentRank,nextObstacle,stepRace,discFlight,type RaceState,type Action,type Runner} from './engine';
import type {CareerSave,RaceResult} from './progression';
import {createRaceGestures} from './gestures';
import {createPickupVisual,updatePickupVisual} from './pickupPresentation';
import {HURDLE_COM} from './racePhysics';

export function repairCanvas(gl:any, wrapper:HTMLElement|null){
 const canvas=gl.domElement as HTMLCanvasElement;
 if(!wrapper)return;
 if(!canvas.isConnected)wrapper.appendChild(canvas);
 canvas.style.display='block';canvas.style.width='100%';canvas.style.height='100%';
 if(canvas.parentElement===wrapper){canvas.style.position='absolute';canvas.style.inset='0';}
}
const hazardNames={hurdle:'JUMP',roll:'ROLL UNDER',fire:'CHANGE LANES',trap:'JUMP / AVOID'};
const rivalColors=['#e0643c','#207a96','#794ddc','#c28b26','#218d70','#ad365e','#476fa5'];

function RaceRunners({race,save,paused,onlineOutfits}:{race:RaceState;save:CareerSave;paused:boolean;onlineOutfits?:Outfit[]}){
 const refs=useRef<Record<number,THREE.Group|null>>({});
 const shadows=useRef<Record<number,THREE.Mesh|null>>({});
 const pose=useMemo(createTrackSample,[]);
 const shadowTexture=useMemo(softContactTexture,[]);
 useEffect(()=>()=>shadowTexture.dispose(),[shadowTexture]);
 const outfits=useMemo(()=>race.runners.map(r=>{
  if(onlineOutfits)return onlineOutfits[r.id];
  if(r.id===0)return save.athletes[save.selected].outfit;
  return defaultOutfit(r.athlete);
 }),[race,save,onlineOutfits]);
 const animRefs=useMemo(()=>race.runners.map(r=>({current:r.anim})),[race]);
 useFrame(()=>{
  for(const r of race.runners){sampleTrack(r.s,r.lat,pose);const group=refs.current[r.id],shadow=shadows.current[r.id];
   if(group){group.position.set(pose.x,r.y,pose.z);group.rotation.y=pose.rotY;}
   if(shadow){shadow.position.set(pose.x,.035,pose.z);shadow.scale.setScalar(Math.max(.64,1+r.y*.27));(shadow.material as THREE.MeshBasicMaterial).opacity=Math.max(.16,.84-r.y*.35);}
  }
 });
 return <group>{race.runners.map(r=><group key={r.id}>
  <RiggedAthleteCharacter ref={(g:THREE.Group|null)=>{refs.current[r.id]=g;}} athlete={r.athlete} animRef={animRefs[r.id]} castShadow={r.id===0} cinematic paused={paused} outfit={outfits[r.id]} isPlayer={r.id===0}/>
  <mesh ref={(g:THREE.Mesh|null)=>{shadows.current[r.id]=g;}} rotation={[-Math.PI/2,0,0]}>
   <planeGeometry args={[1.3,1.55]}/><meshBasicMaterial map={shadowTexture} transparent opacity={.82} depthWrite={false}/>
  </mesh>
 </group>)}</group>;
}

type Part={x:number;y:number;z:number;sx:number;sy:number;sz:number;ry?:number;shape:'box'|'cone'|'sphere';color:string;emissive?:boolean};
const part=(x:number,y:number,z:number,sx:number,sy:number,sz:number,color:string,shape:Part['shape']='box',emissive=false):Part=>({x,y,z,sx,sy,sz,color,shape,emissive});
function obstacleParts(kind:string):Part[]{
 if(kind==='hurdle')return [
  ...[-.94,.94].flatMap(x=>[part(x,.51,0,.09,1.02,.12,'#d7e2e5'),part(x,.055,.16,.21,.10,.54,'#26394a'),part(x,.16,.13,.15,.14,.23,'#647b88'),part(x,.93,0,.16,.22,.16,'#e6edef')]),
  part(0,1.02,0,2.07,.15,.14,'#f7f0e2'),...[-.77,-.25,.27,.79].map(x=>part(x,1.025,.077,.24,.146,.025,'#ad3c33')),
  part(0,.95,-.077,2.0,.025,.018,'#677987')];
 if(kind==='roll')return [...[-.96,.96].flatMap(x=>[part(x,.88,0,.14,1.76,.18,'#354354'),part(x,.07,.13,.29,.14,.72,'#1e2b38'),part(x,.87,0,.18,.88,.20,'#684da2')]),part(0,1.25,0,2.13,.30,.42,'#573a91'),part(0,1.27,.225,1.40,.13,.025,'#e5d7ff'),part(0,1.63,0,.64,.18,.30,'#d8b85d'),part(0,.05,.12,1.9,.02,.62,'#8261c3')];
 if(kind==='fire')return [part(0,.18,0,2.12,.36,.55,'#30323a'),part(0,.35,0,2.12,.12,.52,'#b26037'),...[-.78,-.26,.26,.78].flatMap((x,i)=>[part(x,.95,0,.52,1.45+(i%2)*.26,.40,'#e65722','cone',true),part(x,.77,.08,.32,1.04,.33,'#ffd36a','cone',true),part(x,.41,0,.21,.12,.21,'#1e242d')])];
 return [part(0,.07,0,2.04,.12,1.6,'#343944'),part(0,.14,0,1.65,.025,1.1,'#252c36'),...[-.87,.87].map(x=>part(x,.16,0,.18,.04,1.5,'#e2c347')),...[-.54,0,.54].map(x=>part(x,.25,0,.26,.28,.26,'#8f9aa8','cone')),...[-.7,-.21,.28,.71].map(x=>part(x,.16,.58,.20,.035,.13,'#d1a94d'))];
}
// Low-poly, bevel-rimmed flying disc. Contrasting asymmetric top marks
// make rotation readable even at a distance. The same model is picked up
// and thrown; no spherical projectile or sprite substitution.
type DiscGeometry=NonNullable<ReturnType<typeof mergeGeometries>>;
let discGeometry:DiscGeometry|undefined;
const discMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.36,metalness:.16,emissive:'#074253',emissiveIntensity:.20});
function getDiscGeometry(){
 if(discGeometry)return discGeometry;
 const parts:DiscGeometry[]=[];
 const add=(source:DiscGeometry,color:string,x=0,y=0,z=0,rx=0,ry=0)=>{
  const g=source.index?source.toNonIndexed():source.clone();source.dispose();
  g.rotateX(rx);g.translate(x,y,z);g.rotateY(ry);
  const c=new THREE.Color(color),colors=new Float32Array(g.attributes.position.count*3);
  for(let i=0;i<colors.length;i+=3){colors[i]=c.r;colors[i+1]=c.g;colors[i+2]=c.b;}
  g.setAttribute('color',new THREE.BufferAttribute(colors,3));parts.push(g);
 };
 add(new THREE.CylinderGeometry(.265,.28,.058,24),'#078ca7');
 add(new THREE.TorusGeometry(.255,.027,6,24),'#b2f8ff',0,.012,0,Math.PI/2);
 add(new THREE.CylinderGeometry(.185,.185,.015,24),'#113d54',0,.035,0);
 [0,2.1,4.35].forEach((angle,i)=>add(new THREE.BoxGeometry(i===0?.068:.037,.008,.15),i===0?'#ffdf70':'#d7fcff',0,.047,.139,0,angle));
 add(new THREE.CylinderGeometry(.045,.045,.008,12),'#e3fbff',0,.048,0);
 discGeometry=mergeGeometries(parts)!;parts.forEach(g=>g.dispose());return discGeometry;
}
function FlyingDisc(){
 return <mesh geometry={getDiscGeometry()} material={discMaterial} dispose={null}/>;
}
function CourseObjects({race}:{race:RaceState}){
 const contact=useMemo(()=>{const mat=new THREE.MeshBasicMaterial({map:softContactTexture(),transparent:true,depthWrite:false,opacity:.64});const geo=new THREE.PlaneGeometry(2.7,.88);geo.rotateX(-Math.PI/2);const mesh=new THREE.InstancedMesh(geo,mat,race.obstacles.length),o=new THREE.Object3D(),t=createTrackSample();race.obstacles.forEach((v,i)=>{sampleTrack(v.s,LANE_CENTERS[v.lane],t);o.position.set(t.x,.025,t.z);o.rotation.y=t.rotY;o.updateMatrix();mesh.setMatrixAt(i,o.matrix);});mesh.computeBoundingSphere();return mesh;},[race]);
 useEffect(()=>()=>{contact.geometry.dispose();contact.material.map?.dispose();contact.material.dispose();THREE.InstancedMesh.prototype.dispose.call(contact);},[contact]);
 const batches=useMemo(()=>{
  const groups=new Map<string,{shape:Part['shape'];color:string;emissive:boolean;matrices:any[];parts:{id:number;local:any}[]}>();
  const root=new THREE.Object3D(),dummy=new THREE.Object3D(),pose=createTrackSample();
  for(const o of race.obstacles){
   sampleTrack(o.s,LANE_CENTERS[o.lane],pose);root.position.set(pose.x,0,pose.z);root.rotation.set(0,pose.rotY,0);root.updateMatrix();
   for(const p of obstacleParts(o.kind)){
    const key=p.shape+'|'+p.color+'|'+!!p.emissive;
    if(!groups.has(key))groups.set(key,{shape:p.shape,color:p.color,emissive:!!p.emissive,matrices:[],parts:[]});
    dummy.position.set(p.x,p.y,p.z);dummy.rotation.set(0,p.ry??0,0);dummy.scale.set(p.sx,p.sy,p.sz);dummy.updateMatrix();groups.get(key)!.matrices.push(new THREE.Matrix4().multiplyMatrices(root.matrix,dummy.matrix));groups.get(key)!.parts.push({id:o.id,local:dummy.matrix.clone()});
   }
  }
  return Array.from(groups.values()).map(g=>{
   const geometry=g.shape==='cone'?(g.emissive?new THREE.LatheGeometry([new THREE.Vector2(.22,-.5),new THREE.Vector2(.43,-.32),new THREE.Vector2(.46,-.1),new THREE.Vector2(.28,.14),new THREE.Vector2(.17,.36),new THREE.Vector2(.015,.5)],8):new THREE.ConeGeometry(.5,1,6)):g.shape==='sphere'?new THREE.SphereGeometry(.5,10,8):new RoundedBoxGeometry(1,1,1,1,.07);
   const material=new THREE.MeshStandardMaterial({color:g.color,roughness:g.emissive?.33:.47,metalness:g.emissive?0:.16,emissive:g.emissive?g.color:'#000000',emissiveIntensity:g.emissive?1.25:0});
   if(g.emissive&&g.shape==='cone'){
    const flameTime={value:0};material.userData.flameTime=flameTime;
    material.onBeforeCompile=(shader:any)=>{
     shader.uniforms.flameTime=flameTime;shader.vertexShader='uniform float flameTime; varying float vFlameHeight;\n'+shader.vertexShader;
     shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
       vFlameHeight=position.y+.5; float ph=flameTime*7.0+position.y*3.5;
       transformed.x+=sin(ph)*vFlameHeight*.17; transformed.y+=sin(ph*.71)*vFlameHeight*.11;`);
     shader.fragmentShader='varying float vFlameHeight;\n'+shader.fragmentShader;
     shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`outgoingLight+=mix(vec3(1.0,.62,.15),vec3(.25,.035,.008),vFlameHeight)*.48;
       #include <opaque_fragment>`);
    };material.customProgramCacheKey=()=>'hr-fire-shader-v1';
   }
   const mesh=new THREE.InstancedMesh(geometry,material,g.matrices.length);g.matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();if(mesh.boundingSphere)mesh.boundingSphere.radius+=6;mesh.castShadow=!g.emissive;mesh.receiveShadow=true;mesh.userData.parts=g.parts;return mesh;
  });
 },[race]);
 useEffect(()=>()=>batches.forEach(m=>{m.geometry.dispose();m.material.dispose();THREE.InstancedMesh.prototype.dispose.call(m);}),[batches]);
 // Keep the existing instanced hurdle meshes, but change their matrices
 // whenever physics moves the body. All pieces move as one rigid object.
 const dynamic=useMemo(()=>{
  const byId=new Map<number,{mesh:THREE.InstancedMesh;index:number;local:any;original:any}[]>();
  for(const mesh of batches){mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);(mesh.userData.parts as {id:number;local:any}[]).forEach((part,index)=>{const list=byId.get(part.id)??[];const original=new THREE.Matrix4();mesh.getMatrixAt(index,original);list.push({mesh,index,local:part.local,original});byId.set(part.id,list);});}
  return {byId,dirty:new Set<number>(),completed:new Map<number,string>(),track:createTrackSample(),base:new THREE.Object3D(),body:new THREE.Object3D(),pivot:new THREE.Matrix4().makeTranslation(0,-HURDLE_COM,0),world:new THREE.Matrix4(),matrix:new THREE.Matrix4(),shadow:new THREE.Object3D()};
 },[batches]);
 const pickups=useRef<Record<number,THREE.Group|null>>({});
 const pickupVisuals=useMemo(()=>race.pickups.map(()=>createPickupVisual()),[race]);
 const receiverPose=useMemo(createTrackSample,[]);
 const pickupPoses=useMemo(()=>race.pickups.map(i=>{const p=createTrackSample();sampleTrack(i.s,LANE_CENTERS[i.lane],p);return p;}),[race]);
 useFrame(({clock},dt)=>{
  const t=clock.elapsedTime;
  for(const mesh of batches)if(mesh.material.userData.flameTime)mesh.material.userData.flameTime.value=t;
  for(let i=0;i<race.obstacles.length;i++){
   const o=race.obstacles[i],b=o.body,parts=dynamic.byId.get(o.id);
   if(!parts)continue;
   if(!b&&!dynamic.dirty.has(o.id))continue;
   // A stopped body only updates once, including authoritative reconciles.
   const key=b?.sleep?[b.s,b.x,b.y,b.pitch,b.yaw].join(','):'';
   if(key&&dynamic.completed.get(o.id)===key)continue;
   if(key)dynamic.completed.set(o.id,key);else dynamic.completed.delete(o.id);
   sampleTrack(o.s+(b?.s??0),LANE_CENTERS[o.lane]+(b?.x??0),dynamic.track);
   const pose=dynamic.track;
   if(b){
    dynamic.dirty.add(o.id);
    dynamic.base.position.set(pose.x,0,pose.z);dynamic.base.rotation.set(0,pose.rotY,0);dynamic.base.updateMatrix();
    dynamic.body.position.set(0,b.y,0);dynamic.body.rotation.set(-b.pitch,b.yaw,0,'YXZ');dynamic.body.updateMatrix();
    dynamic.world.multiplyMatrices(dynamic.base.matrix,dynamic.body.matrix).multiply(dynamic.pivot);
    for(const part of parts){dynamic.matrix.multiplyMatrices(dynamic.world,part.local);part.mesh.setMatrixAt(part.index,dynamic.matrix);part.mesh.instanceMatrix.needsUpdate=true;}
   }else{
    dynamic.dirty.delete(o.id);for(const part of parts){part.mesh.setMatrixAt(part.index,part.original);part.mesh.instanceMatrix.needsUpdate=true;}
   }
   dynamic.shadow.position.set(pose.x,.025,pose.z);dynamic.shadow.rotation.set(0,pose.rotY+(b?.yaw??0),0);dynamic.shadow.scale.set(1,1,b?1+.6*Math.abs(Math.sin(b.pitch)):1);dynamic.shadow.updateMatrix();contact.setMatrixAt(i,dynamic.shadow.matrix);contact.instanceMatrix.needsUpdate=true;
  }

  for(let n=0;n<race.pickups.length;n++){
   const item=race.pickups[n],g=pickups.current[item.id];if(!g)continue;
   const v=updatePickupVisual(pickupVisuals[n],item,dt);
   g.visible=v.visible;if(!v.visible)continue;
   const origin=pickupPoses[n],bob=.75+Math.sin(t*4+item.id)*.09;
   const r=v.owner===undefined?undefined:race.runners[v.owner];
   if(r){
    // A short magnetic arc and spin into the actual athlete, whether local
    // or remote. No extra models, physics bodies or per-frame allocations.
    const f=v.progress,e=f*f*(3-2*f);
    sampleTrack(r.s,r.lat,receiverPose);
    g.position.set(origin.x+(receiverPose.x-origin.x)*e,bob+(r.y+1.05-bob)*e+Math.sin(Math.PI*f)*.55,origin.z+(receiverPose.z-origin.z)*e);
    g.scale.setScalar(1-.88*e);g.rotation.y=t*1.8+f*9;
   }else{g.position.set(origin.x,bob,origin.z);g.scale.setScalar(1);g.rotation.y=t*1.8;}
  }
 });
 return <group><primitive object={contact} dispose={null}/>{batches.map((mesh,i)=><primitive key={i} object={mesh} dispose={null}/>)}{race.pickups.map((i,n)=><group key={i.id} ref={(g:THREE.Group|null)=>{pickups.current[i.id]=g;}} position={[pickupPoses[n].x,.75,pickupPoses[n].z]}>
  {i.kind==='coin'?<group>
   <mesh rotation={[Math.PI/2,0,0]}><cylinderGeometry args={[.24,.24,.095,24]}/><meshStandardMaterial color="#e4ad39" metalness={.82} roughness={.27} emissive="#3a2307" emissiveIntensity={.12}/></mesh>
   {[-.053,.053].map(z=><group key={z} position={[0,0,z]}>
   <mesh><torusGeometry args={[.205,.023,6,24]}/><meshStandardMaterial color="#ffe5a0" metalness={.72} roughness={.26}/></mesh>
   <mesh rotation={[Math.PI/4,0,Math.PI/4]}><boxGeometry args={[.13,.13,.018]}/><meshStandardMaterial color="#ffd27a" metalness={.70} roughness={.38}/></mesh></group>)}
  </group>:<group rotation={[.35,0,.09]}><FlyingDisc/></group>}
  <mesh rotation={[Math.PI/2,0,0]}><torusGeometry args={[.33,.013,5,24]}/><meshBasicMaterial color={i.kind==='coin'?'#ffda8b':'#7fe8f9'} transparent opacity={.85}/></mesh>
 </group>)}</group>;
}
function Projectiles({race}:{race:RaceState}){
 const refs=useRef<(THREE.Group|null)[]>([]),spins=useRef<(THREE.Group|null)[]>([]),pose=useMemo(createTrackSample,[]);
 useFrame(()=>{for(let i=0;i<refs.current.length;i++){
  const g=refs.current[i],shot=race.shots[i],spin=spins.current[i];if(!g)continue;
  g.visible=!!shot;if(!shot)continue;
  const r=race.runners[shot.target];if(!r){g.visible=false;continue;}
  const f=discFlight(shot,r);sampleTrack(f.s,f.lat,pose);
  g.position.set(pose.x,f.y,pose.z);g.rotation.set(f.pitch,pose.rotY-f.heading,f.bank,'YXZ');
  if(spin)spin.rotation.y=f.spin;
 }});
 // Throws last under one second; each player has a cooldown. Bound the pool
 // at 16 for 8 racers (including brief overlap near the end of a flight).
 return <group>{Array.from({length:16},(_,i)=><group visible={false} key={i} ref={(m:THREE.Group|null)=>{refs.current[i]=m;}}><group ref={(m:THREE.Group|null)=>{spins.current[i]=m;}}><FlyingDisc/></group></group>)}</group>;
}
type Hud={shoveReady:boolean;fallenHurdles:number;animation:string;height:number;lane:number;rank:number;progress:number;countdown:number;time:number;balls:number;coins:number;power:number;message:string;next:string;nextDistance:number;speed:number;opponents:{name:string;progress:number;id:number}[]};
function snapshot(race:RaceState):Hud{const p=race.runners[0],n=nextObstacle(race);return {shoveReady:race.countdown<=0&&canShove(p)&&!!findShoveTarget(race.runners,p),fallenHurdles:race.obstacles.filter(o=>!!o.body).length,animation:p.anim.animState,height:p.y,lane:p.lane,rank:currentRank(race),progress:p.s/race.spec.distance,countdown:Math.ceil(race.countdown),time:race.time,balls:race.balls,coins:race.coins,power:race.power,message:race.calloutTime>0?race.callout:'',next:n?hazardNames[n.kind]:'',nextDistance:n?Math.round(n.s-p.s):0,speed:Math.round(p.speed*3.6),opponents:race.runners.slice(1).map(r=>({name:r.name,progress:Math.max(0,r.s/race.spec.distance),id:r.id}))};}
type GraphicsMode='auto'|'cinematic'|'performance';
type OnlineControls={frame:(dt:number)=>void;action:(a:Action)=>void;connected:boolean;outfits:Outfit[];loading:boolean;onRenderReady:()=>void;cancel?:()=>void};
const RaceWorld=React.memo(function RaceWorld({race,save,paused,queue,onHud,onDone,online,graphics}:{race:RaceState;save:CareerSave;paused:boolean;queue:React.MutableRefObject<Action[]>;onHud:(h:Hud)=>void;onDone:(r:RaceResult)=>void;online?:OnlineControls;graphics:GraphicsMode}){
 const pose=useMemo(createTrackSample,[]),ahead=useMemo(createTrackSample,[]),desired=useMemo(()=>new THREE.Vector3(),[]),look=useMemo(()=>new THREE.Vector3(),[]);
 const hudAccum=useRef(0),finished=useRef(false),cameraReady=useRef(false);
 const renderBudget=useRef({elapsed:0,frames:0,fast:0,dpr:1.25,slow:0}),warmFrames=useRef(0),quality=useRef(2);
 useFrame(({camera,size,setDpr},delta)=>{
  if(graphics!=='auto'){
   const b=renderBudget.current,target=graphics==='cinematic'?1.5:.85;
   quality.current=graphics==='cinematic'?2:0;if(b.dpr!==target){b.dpr=target;setDpr(target);}b.elapsed=0;b.frames=0;b.fast=0;b.slow=0;
  }else{
   // Scale pixel fill, optional screen effects and distant crowd detail, not
   // simulation precision or the core stadium/runner assets.
   const b=renderBudget.current;b.elapsed+=Math.min(delta,.5);b.frames++;
   if(b.elapsed>=.8){
    const fps=b.frames/b.elapsed;
    if(fps<27){if(++b.slow>=2)quality.current=0;}else if(fps>48){b.slow=0;if(b.fast>=2||quality.current===2)quality.current=2;}else b.slow=0;
    if(fps<30&&b.dpr>.75){b.dpr=Math.max(.75,b.dpr-.15);setDpr(b.dpr);b.fast=0;}
    else if(fps>53&&b.dpr<1.25){if(++b.fast>=4){quality.current=2;b.dpr=Math.min(1.25,b.dpr+.15);setDpr(b.dpr);b.fast=0;}}
    else b.fast=0;
    b.elapsed=0;b.frames=0;
   }
  }
  if(online){
   online.frame(delta);
   if(warmFrames.current<3&&++warmFrames.current===3)online.onRenderReady();
  }
  else if(!paused&&!race.done){let remain=Math.min(delta,.35),actions=queue.current.splice(0);while(remain>.0001){const dt=Math.min(remain,1/60);stepRace(race,dt,actions);actions=[];remain-=dt;}}
  else queue.current.length=0;
  const p=race.runners[0];sampleTrack(p.s,p.lat,pose);sampleTrack(p.s+8.5,p.lat*.65,ahead);
  const portrait=size.height>size.width,dist=portrait?7.45:4.9;
  desired.set(pose.x-pose.tx*dist,portrait?3.8+p.y*.2:2.83+p.y*.22,pose.z-pose.tz*dist);
  look.set(ahead.x,1.1+p.y*.19,ahead.z);
  if(!cameraReady.current){camera.position.copy(desired);cameraReady.current=true;}else camera.position.lerp(desired,1-Math.exp(-Math.min(delta,.15)*9));camera.lookAt(look);
  if(camera instanceof THREE.PerspectiveCamera){const fov=THREE.MathUtils.lerp(camera.fov,(portrait?62:58)+(p.boost>0?4:0),1-Math.exp(-Math.min(delta,.15)*5));if(Math.abs(camera.fov-fov)>.025){camera.fov=fov;camera.updateProjectionMatrix();}}
  hudAccum.current+=delta;if(hudAccum.current>.085){hudAccum.current=0;onHud(snapshot(race));}
  if(race.done&&!finished.current){finished.current=true;onDone(race.done);}
 },-1);
 return <>
  <CinematicStadium raceLength={race.spec.distance} level={race.spec.level} quality={quality}/>
  <CinematicLighting race={race} quality={quality}/><RaceParticles race={race} paused={paused}/><CinematicPost race={race} quality={quality} force={graphics==='cinematic'}/>
  <CourseObjects race={race}/><RaceRunners race={race} save={save} paused={online?false:paused} onlineOutfits={online?.outfits}/><Projectiles race={race}/>
 </>;
});

class RaceError extends React.Component<{children:React.ReactNode;onExit:()=>void},{failed:boolean}>{
 state={failed:false};static getDerivedStateFromError(){return {failed:true};}
 render(){return this.state.failed?<div className="hr-race-error"><h2>3D renderer unavailable</h2><p>Try reloading in a browser with WebGL enabled.</p><button className="hr-primary" onClick={this.props.onExit}>Back to career</button></div>:this.props.children;}
}
type RaceProps={save:CareerSave;level:number;onDone:(r:RaceResult)=>void;onExit:()=>void};
export default function CareerRace(props:RaceProps){
 const {save,level,onExit}=props;
 const race=useMemo(()=>createRace(save,level),[level,save]);
 const ids=race.runners.map(r=>r.athlete);
 const assets=useRunnerAssets(ids);
 useEffect(()=>{if(assets.ready)return;const back=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();onExit();}};window.addEventListener('keydown',back);return()=>window.removeEventListener('keydown',back);},[assets.ready,onExit]);
 // Do not mount the simulated race or start its countdown before every model
 // has been downloaded and parsed. Never substitute a different runner.
 if(!assets.ready)return <div className="hr-race-preload"><section className="hr-panel hr-preload-panel" role="status" aria-live="polite"><div className="hr-preload-portraits">{ids.map(id=><img key={id} alt="" src={new URL('portraits/'+id+'.png',document.baseURI).href}/>)}</div><h1>{assets.failed?'Unable to load the race':'Preparing the race'}</h1><p>{assets.failed?'Check your connection and retry.':assets.readyCount+' / '+ids.length+' athletes ready'}</p><div className="hr-progress-track"><i style={{width:100*assets.readyCount/ids.length+'%'}}/></div>{assets.failed&&<button className="hr-primary" onClick={assets.retry}>Retry loading</button>}<button className="hr-secondary" onClick={onExit}>Back to career</button></section></div>;
 return <LoadedCareerRace {...props} race={race}/>;
}
export function LoadedCareerRace({save,level,onDone,onExit,race,online}:RaceProps&{race:RaceState;online?:OnlineControls}){
 const queue=useRef<Action[]>([]),canvas=useRef<HTMLDivElement>(null);
 const [graphics,setGraphics]=useState<GraphicsMode>(()=>{try{const v=localStorage.getItem('hr-mobile-graphics-v1');return v==='cinematic'||v==='performance'?v:'auto';}catch{return 'auto';}});
 useEffect(()=>{try{localStorage.setItem('hr-mobile-graphics-v1',graphics);}catch{}},[graphics]);
 const [paused,setPaused]=useState(false),[hud,setHud]=useState(()=>snapshot(race)),[confirmExit,setConfirmExit]=useState(false);
 const push=(a:Action)=>{if(paused||race.done||race.countdown>0||race.runners[0].finished)return;if(online){if(online.connected&&!online.loading)online.action(a);return;}if(queue.current.length<12)queue.current.push(a);};
 const active=!paused&&hud.countdown===0&&(!online||(online.connected&&!online.loading))&&!race.runners[0].finished;
 const inputRef=useRef({push,active});
 inputRef.current={push,active};
 const gestures=useMemo(()=>createRaceGestures(a=>{inputRef.current.push(a);},online?{swipePx:18,doubleTapMs:220}:undefined),[race,!!online]);
 useEffect(()=>{if(!active)gestures.reset();},[active,gestures]);
 useEffect(()=>()=>gestures.reset(),[gestures]);
 const gestureStart=(e:React.PointerEvent<HTMLDivElement>)=>{
  if(!(online?(!paused&&online.connected&&!online.loading&&race.countdown<=0&&!race.runners[0].finished):active)||!e.isPrimary||(e.pointerType==='mouse'&&e.button!==0)||(e.target instanceof Element&&e.target.closest('button,input,a,[role="dialog"]')))return;
  if(gestures.start(e.pointerId,e.clientX,e.clientY,performance.now())){
   e.preventDefault();
   try{e.currentTarget.setPointerCapture(e.pointerId);}catch{}
  }
 };

 useEffect(()=>{
  const map:Record<string,Action>={ArrowLeft:'left',a:'left',A:'left',ArrowRight:'right',d:'right',D:'right',ArrowUp:'jump',w:'jump',W:'jump',' ':'jump',ArrowDown:'roll',s:'roll',S:'roll',e:'push',E:'push',f:'throw',F:'throw',Shift:'boost'};
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();setPaused(v=>!v);return;}if(map[e.key]){e.preventDefault();if(!e.repeat)inputRef.current.push(map[e.key]);}};
  window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
 },[paused,race]);
 useEffect(()=>{const vis=()=>{if(document.hidden)setPaused(true);};document.addEventListener('visibilitychange',vis);return()=>document.removeEventListener('visibilitychange',vis);},[]);
 useEffect(()=>{if(paused)queue.current.length=0;},[paused]);
 const button=(action:Action,label:string,icon:React.ReactNode,extra='')=><button type="button" aria-label={label} className={'hr-control '+extra} onPointerDown={e=>{e.preventDefault();push(action);}} onClick={e=>{if(e.detail===0)push(action);}}>{icon}<span>{label}</span></button>;
 return <div className={'hr-race'+(active?' hr-gestures-active':'')} data-knocked-hurdles={hud.fallenHurdles} data-player-animation={hud.animation} data-player-height={hud.height.toFixed(3)} data-player-lane={hud.lane} data-push-in-range={hud.shoveReady}
  onPointerDown={gestureStart}
  onPointerMove={e=>gestures.move(e.pointerId,e.clientX,e.clientY)}
  onPointerUp={e=>gestures.end(e.pointerId,e.clientX,e.clientY,performance.now())}
  onPointerCancel={e=>gestures.cancel(e.pointerId)}
  onLostPointerCapture={e=>gestures.cancel(e.pointerId)}
  onContextMenu={e=>{if(active&&!(e.target instanceof Element&&e.target.closest('button')))e.preventDefault();}}>
  <div className="hr-race-canvas" ref={canvas}>
   <RaceError onExit={onExit}><Canvas dpr={1.25} shadows={{type:THREE.PCFSoftShadowMap}} camera={{fov:62,near:.1,far:420,position:[44.8,3,41]}} gl={{antialias:true,powerPreference:'high-performance',alpha:false}} onCreated={({gl})=>{repairCanvas(gl,canvas.current);gl.toneMapping=THREE.ACESFilmicToneMapping;gl.toneMappingExposure=.94;gl.shadowMap.type=THREE.PCFSoftShadowMap;}}>
    <RaceWorld race={race} save={save} paused={paused} queue={queue} onHud={setHud} onDone={onDone} online={online} graphics={graphics}/>
   </Canvas></RaceError>
  </div>
  <div className="hr-race-top">
    <div className="hr-rank"><b>{hud.rank}<small>/{race.runners.length}</small></b><span>POSITION</span></div>
    <div className="hr-race-progress"><div className="hr-race-meta"><b>LEVEL {level}</b><span>{Math.round(hud.progress*race.spec.distance)} / {race.spec.distance} m</span></div><div className="hr-progress-track"><i style={{width:(hud.progress*100)+'%'}}/>{hud.opponents.map(o=><span title={o.name} key={o.id} style={{left:(o.progress*100)+'%',background:rivalColors[o.id-1]}}/>)}<em style={{left:(Math.max(0,hud.progress)*100)+'%'}}/></div></div>
    <div className="hr-race-currency"><Coins size={18}/>{hud.coins}<Disc3 size={18}/>{hud.balls}</div><button className="hr-icon-button" aria-label={online?"Race menu":"Pause race"} onClick={()=>setPaused(true)}><Pause size={20}/></button>
  </div>
  {hud.countdown>0&&!online?.loading&&<div className="hr-countdown">{hud.countdown}</div>}
  {online?.loading&&<div className="hr-overlay"><div className="hr-modal" role="dialog" aria-label="Preparing race"><h2>Preparing the race</h2><p>Waiting for every phone's 3D scene to be ready.</p><div className="hr-model-spinner" style={{alignSelf:'center'}}/>{online.cancel&&<button className="hr-secondary" onClick={online.cancel}>Cancel start</button>}<button className="hr-secondary" onClick={onExit}>Leave room</button></div></div>}
  {online&&!online.connected&&<div className="hr-online-banner">Reconnecting… race continues</div>}
  {online&&race.runners[0].finished>0&&<div className="hr-online-banner">Finished! Waiting for other runners…</div>}
  {hud.message&&hud.countdown===0&&<div className="hr-callout">{hud.message}</div>}
  {hud.next&&hud.countdown===0&&<div className="hr-next-hazard">{hud.next} <b>{hud.nextDistance} m</b></div>}
  <div className="hr-power"><Zap size={14}/><div><i style={{width:hud.power+'%'}}/></div><b>{Math.floor(hud.power)}%</b></div>
  <div className="hr-race-controls"><div className="hr-steer">{button('left','Left',<ArrowLeft/>)}{button('right','Right',<ArrowRight/>)}</div><div className="hr-actions">{button('throw','Throw',<Disc3/>,hud.balls?'hr-active':'hr-muted')}{button('push','Push',<Hand/>,hud.shoveReady?'hr-active':'')}{button('boost','Boost',<Zap/>,hud.power>=35?'hr-active':'hr-muted')}{button('roll','Roll',<RotateCw/>,'hr-roll')}{button('jump','Jump',<ArrowUp/>,'hr-jump')}</div></div>
  {paused&&<div className="hr-overlay"><div className="hr-modal" role="dialog" aria-label="Race paused"><h2>{confirmExit?'Leave race?':online?'Race menu':'Race paused'}</h2><p>{confirmExit?'You will leave this race.':online?'Online races cannot be paused. Your runner continues while this menu is open.':'Your race will continue from exactly where you stopped.'}</p>{!confirmExit&&<p className="hr-gesture-help">Swipe up to jump, down to roll, left or right to steer. Tap to push, double tap to boost. Use Throw to launch a spinning disc.</p>}{!confirmExit&&<label className="hr-graphics-setting">Graphics quality<select aria-label="Graphics quality" value={graphics} onChange={e=>setGraphics(e.target.value as GraphicsMode)}><option value="auto">Auto (recommended)</option><option value="cinematic">Cinematic</option><option value="performance">Performance</option></select></label>}{confirmExit?<><button className="hr-primary" onClick={onExit}>Leave race</button><button className="hr-secondary" onClick={()=>setConfirmExit(false)}>Keep playing</button></>:<><button className="hr-primary" onClick={()=>setPaused(false)}><Play size={18}/> Resume</button><button className="hr-secondary" onClick={()=>setConfirmExit(true)}>Exit to career</button></>}</div></div>}
 </div>;
}
