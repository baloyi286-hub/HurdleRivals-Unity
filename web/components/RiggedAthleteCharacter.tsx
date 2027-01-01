import {useFrame} from '@react-three/fiber';
import React, {forwardRef, useEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {type GLTF} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {clone} from 'three/examples/jsm/utils/SkeletonUtils.js';
import {getConfig} from '../constants';
import {ImpactRagdoll} from './ImpactRagdoll';
import {TwoHandShove} from './TwoHandShove';
import type {AthleteId, RunnerAnimData} from '../types';
import type {Outfit} from '../career/progression';
import {getRunner,useRunnerAssets} from './runnerAssets';
import {type AthleteCharacterProps} from './AthleteCharacter';

// The existing runner group continues to own the track position, facing and
// jump physics. The imported skeleton drives only the character's visual pose.
type Clip = 'Idle' | 'Crouch' | 'Run' | 'Jump' | 'Land' | 'PushLeft' |
  'PushRight' | 'Roll' | 'Stumble' | 'Fall' | 'Getup' | 'Victory' | 'Defeat';

function selectClip(data: RunnerAnimData): Clip {
  switch (data.animState) {
    case 'crouch': return 'Crouch';
    case 'accel':
    case 'run': return 'Run';
    case 'jump':
    case 'hurdle': return 'Jump';
    case 'land': return 'Land';
    case 'roll': return 'Roll';
    case 'push': return 'Run'; // two-arm IK over the running stride
    case 'pushed':
    case 'stumble': return 'Stumble';
    case 'fall': return 'Fall';
    case 'getup': return 'Getup';
    case 'victory': return 'Victory';
    case 'defeat': return 'Defeat';
    default: return 'Idle';
  }
}
const cyclic: ReadonlySet<Clip> = new Set(['Idle','Crouch','Run','Victory','Defeat']);

// Make a staged recovery from this athlete's existing rig: chest lifts,
// one knee comes underneath, then the runner stands and accelerates.
// The authored crouch replaces the old straight reversal of the fall clip.
function recoveryClip(scene:THREE.Object3D,clips:any[]){
 const bones:any[]=[];scene.traverse((o:any)=>{if(o.isBone)bones.push(o);});
 const getup=clips.find(c=>c.name==='Getup'),crouch=clips.find(c=>c.name==='Crouch'),idle=clips.find(c=>c.name==='Idle');
 if(!getup||!crouch||!idle)return getup;
 const saved=bones.map(b=>({p:b.position.clone(),q:b.quaternion.clone()})),samples=bones.map(()=>({p:[] as number[],q:[] as number[]}));
 const sampler=new THREE.AnimationMixer(scene),times=[0,.20,.47,.64,1];
 const keys=[[getup,0],[getup,getup.duration*.32],[crouch,crouch.duration*.12],[crouch,crouch.duration*.19],[idle,0]];
 for(const [clip,time] of keys){
  sampler.stopAllAction();const a=sampler.clipAction(clip);a.reset().play();a.paused=true;a.time=time;sampler.update(0);
  bones.forEach((b,i)=>{samples[i].p.push(...b.position.toArray());samples[i].q.push(...b.quaternion.toArray());});
 }
 sampler.stopAllAction();sampler.uncacheRoot(scene);
 bones.forEach((b,i)=>{b.position.copy(saved[i].p);b.quaternion.copy(saved[i].q);});
 return new THREE.AnimationClip('Getup',1,bones.flatMap((b,i)=>[new THREE.VectorKeyframeTrack(b.name+'.position',times,samples[i].p),new THREE.QuaternionKeyframeTrack(b.name+'.quaternion',times,samples[i].q)]));
}

function AnimatedModel({gltf, animRef, castShadow = true, paused = false, outfit, cinematic=false}: {
  gltf: GLTF;
  animRef: React.MutableRefObject<RunnerAnimData>;
  castShadow?: boolean;
  paused?: boolean;
  outfit?: Partial<Outfit>;
  cinematic?: boolean;
}) {
  const lean = useRef<THREE.Group>(null);
  const aura = useRef<THREE.Mesh>(null);
  const model = useMemo(() => {
    // Clone skeletons separately, while sharing the immutable GPU meshes and materials.
    const scene = clone(gltf.scene);
    scene.rotation.y = Math.PI; // GLB +Z, original gameplay heading -Z.
    scene.scale.setScalar(1.10);
    const customMaterials: any[] = [];
    const recolor = (original: any) => {
      const name=String(original.name ?? '');
      const color = name.startsWith('Skin |') ? outfit?.skin : (/Rich chestnut|Midnight indigo/.test(name)||name.startsWith('Hair |')) ? outfit?.hair : name.startsWith('Training top |') ? outfit?.shirt : name.startsWith('Legwear |') ? outfit?.pants : name==='Shoe upper' ? outfit?.shoes : undefined;
      if ((!color&&!cinematic) || !original.color) return original;
      const material=original.clone();if(color)material.color.set(color);
      if(cinematic&&material.isMeshStandardMaterial){
        if(name.startsWith('Skin |')){material.roughness=.56;material.metalness=0;material.emissive.copy(material.color);material.emissiveIntensity=.025;
          // Mobile-friendly thin-surface scattering: a subtle warm transmission
          // lobe on skin facing away from the afternoon key light.
          material.onBeforeCompile=(shader:any)=>{
            shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
              vec3 skinSun=normalize((viewMatrix*vec4(-0.22,0.30,-0.928,0.0)).xyz);
              float skinTransmission=pow(max(0.0,dot(-normal,skinSun)),2.1);
              outgoingLight+=diffuseColor.rgb*vec3(0.22,0.075,0.025)*skinTransmission;
              #include <opaque_fragment>`);
          };
          material.customProgramCacheKey=()=>'hr-skin-transmission-v1';
        }
        else if(/Hair |Rich chestnut|Midnight indigo/.test(name)){material.roughness=.37;material.metalness=.025;}
        else if(/Training top|Legwear/.test(name)){material.roughness=.82;material.metalness=0;}
        else if(/Shoe/.test(name)){material.roughness=.53;}
      }
      customMaterials.push(material);return material;
    };
    scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = castShadow;
        object.receiveShadow = false;
        if (outfit||cinematic) object.material = Array.isArray(object.material) ? object.material.map(recolor) : recolor(object.material);
        // Bind-pose bounds are unreliable for extreme animated poses on skinned meshes.
        if (object instanceof THREE.SkinnedMesh) object.frustumCulled = false;
      }
    });
    const mixer = new THREE.AnimationMixer(scene);
    const recovery=recoveryClip(scene,gltf.animations);
    const actions = new Map(gltf.animations.map((clip) => [clip.name, mixer.clipAction(clip.name==='Getup'&&recovery?recovery:clip)]));
    scene.updateWorldMatrix(true,true);
    const ragdoll=new ImpactRagdoll(scene);
    const root=ragdoll.bones.get('Root');
    const shove=new TwoHandShove(scene,ragdoll.bones);
    // Sample the actual bind-pose shoe sole in foot coordinates, so floor
    // support follows the rig's rotating ankles rather than a fixed capsule.
    const soles:{bone:THREE.Object3D;point:THREE.Vector3}[]=[];
    for(const [side,x] of [['L',.122],['R',-.122]] as const){
      const foot=ragdoll.bones.get('Foot'+side);
      if(foot)for(const z of [-.063,.164])soles.push({bone:foot,point:foot.worldToLocal(scene.localToWorld(new THREE.Vector3(x,.025,z)))});
    }
    return {scene, mixer, actions, customMaterials, ragdoll,shove,root,soles,soleTemp:new THREE.Vector3()};
  }, [gltf, castShadow, outfit, cinematic]);
  const stride=useRef(0);
  const active = useRef<{name: Clip; action: ReturnType<typeof THREE.AnimationMixer.prototype.clipAction>} | null>(null);

  useEffect(() => {
    active.current = null;
    return () => {
      model.mixer.stopAllAction();
      model.mixer.uncacheRoot(model.scene);
      model.customMaterials.forEach(material=>material.dispose());
    };
  }, [model]);

  useFrame((_, rawDelta) => {
    const data = animRef.current;
    const dt = Math.min(rawDelta, 0.08);
    const name = selectClip(data);
    const action = model.actions.get(name) ?? model.actions.get('Idle');
    // Keep the last live running pose as the impulse's starting posture
    // (not the first frame of the canned fall).  
    if(data.impact&&name==='Fall'&&model.ragdoll.serial!==data.impact.serial){
      model.ragdoll.start(data.impact,Math.max(0,data.stateTime),-data.y/1.1);
    }
    if (!action) return;

    if (active.current?.name !== name) {
      if(name==='Run'&&data.gait!==undefined)stride.current=data.gait;
      const previous = active.current?.action;
      action.reset();
      action.paused=false;
      action.enabled = true;
      action.setEffectiveWeight(1);
      action.setLoop(cyclic.has(name) ? THREE.LoopRepeat : THREE.LoopOnce, cyclic.has(name) ? Infinity : 1);
      action.clampWhenFinished = !cyclic.has(name);
      action.play();
      if (previous && previous !== action) previous.crossFadeTo(action, name === 'Jump' || name === 'Land' ? 0.065 : 0.12, false);
      active.current = {name, action};
    }

    // Run cadence tracks the simulation speed, including power boosts.
    if (name === 'Run') {
      if(data.gait!==undefined){
        // The contact cycle is driven by actual movement, not render FPS.
        // Smooth the network's phase reconciliation around the wrap point.
        const error=((data.gait-stride.current+1.5)%1)-.5;
        if(!paused)stride.current=(stride.current+dt*THREE.MathUtils.clamp(data.speedRatio*16.2/7.6,.15,2.55)+error*Math.min(1,dt*9)+1)%1;
        action.paused=true;action.time=action.getClip().duration*stride.current;
      }else{action.paused=false;action.setEffectiveTimeScale(THREE.MathUtils.clamp(0.85 + data.speedRatio * 0.95 + (data.surging ? 0.18 : 0), 0.8, 2.4));}
    } else if (name === 'Jump') {
      // Jump and hurdle are two states within one continuous physics-controlled jump.
      // Seek the same clip as vertical velocity changes, rather than jumping twice.
      const initialVy = data.gait===undefined?Math.max(1, getConfig('jumpVelocity')):10.6;
      const progress = THREE.MathUtils.clamp((initialVy - data.vy) / (2 * initialVy), 0, 0.999);
      action.paused = true;
      action.time = action.getClip().duration * progress;
    } else if(name==='Getup'&&data.impact){
      action.paused=true;action.time=action.getClip().duration*THREE.MathUtils.clamp(data.stateTime/data.impact.recover,0,.999);
    } else {
      const realDuration = name === 'Roll' ? 0.72 : name === 'Land' ? 0.14 : name === 'PushLeft' || name === 'PushRight' ? 0.26 :
        name === 'Stumble' ? (data.animState === 'pushed' ? 0.22 : 0.72) :
        name === 'Fall' ? (data.impact?.down??.44) : name === 'Getup' ? (data.impact?.recover??.39) : null;
      action.setEffectiveTimeScale(realDuration ? action.getClip().duration / realDuration : 1);
    }

    if (!paused) model.mixer.update(dt);
    else model.mixer.update(0);
    if(data.animState==='push')model.shove.apply(data.pushDir,data.stateTime);
    if(data.impact&&name==='Fall'&&model.ragdoll.active){
      if(!paused)model.ragdoll.advance(Math.min(data.impact.down,data.stateTime+.008),-data.y/1.1);
      model.ragdoll.apply();
    }else if(name==='Getup'&&model.ragdoll.active){
      // Recover from the actual settled pose; blend into the existing
      // hand/leg-assisted stand-up animation instead of snapping upright.
      model.ragdoll.blendToAnimation(data.stateTime/.30);
    }else if(name!=='Fall'){
      model.ragdoll.active=false;
      if((name==='Run'||(name==='Getup'&&data.stateTime>.30))&&model.root&&data.gait!==undefined){
        model.scene.updateWorldMatrix(true,true);let floor=Infinity;
        for(const sole of model.soles){const p=model.scene.worldToLocal(sole.bone.localToWorld(model.soleTemp.copy(sole.point)));floor=Math.min(floor,p.y);}
        if(floor<.012){model.root.position.y+=Math.min(.13,.012-floor);}
      }
    }

    if (lean.current && !paused) {
      const roll = data.impact?0:name === 'Stumble' && data.animState === 'pushed' ? -data.pushDir * 0.22 : -data.lateralLean * 0.16;
      lean.current.rotation.z = THREE.MathUtils.lerp(lean.current.rotation.z, roll, Math.min(1, dt * 10));
    }
    if (aura.current) aura.current.visible = data.surging&&!cinematic;
  });

  return (
    <group ref={lean}>
      <mesh ref={aura} position={[0, 0.88, 0]} visible={false}>
        <capsuleGeometry args={[0.37, 1.0, 6, 10]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.17} depthWrite={false} />
      </mesh>
      <primitive object={model.scene} dispose={null} />
    </group>
  );
}

export const RiggedAthleteCharacter = forwardRef<THREE.Group, AthleteCharacterProps & {paused?: boolean; outfit?: Partial<Outfit>; cinematic?:boolean}>(
  function RiggedAthleteCharacter({athlete, animRef, castShadow, paused, outfit, cinematic}, ref) {
    useRunnerAssets([athlete]);
    const asset=getRunner(athlete);
    return (
      <group ref={ref}>
        {asset&&<AnimatedModel key={athlete} gltf={asset} animRef={animRef} castShadow={castShadow} paused={paused} outfit={outfit} cinematic={cinematic} />}
      </group>
    );
  }
);
