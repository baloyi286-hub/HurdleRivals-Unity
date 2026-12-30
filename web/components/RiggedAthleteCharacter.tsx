import {useFrame} from '@react-three/fiber';
import React, {forwardRef, useEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {type GLTF} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {clone} from 'three/examples/jsm/utils/SkeletonUtils.js';
import {getConfig} from '../constants';
import type {AthleteId, RunnerAnimData} from '../types';
import type {Outfit} from '../career/progression';
import {getRunner,useRunnerAssets} from './runnerAssets';
import {packAthlete} from './cinematic/packedAthlete';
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
    case 'push': return data.pushDir >= 0 ? 'PushRight' : 'PushLeft';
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
    const packed=cinematic?packAthlete(scene):undefined;
    const mixer = new THREE.AnimationMixer(scene);
    const actions = new Map(gltf.animations.map((clip) => [clip.name, mixer.clipAction(clip)]));
    return {scene, mixer, actions, customMaterials,packed};
  }, [gltf, castShadow, outfit, cinematic]);
  const active = useRef<{name: Clip; action: ReturnType<typeof THREE.AnimationMixer.prototype.clipAction>} | null>(null);

  useEffect(() => {
    active.current = null;
    return () => {
      model.mixer.stopAllAction();
      model.mixer.uncacheRoot(model.scene);
      model.customMaterials.forEach(material=>material.dispose());
      model.packed?.dispose();
    };
  }, [model]);

  useFrame((_, rawDelta) => {
    if(paused&&active.current)return;
    const data = animRef.current;
    const dt = Math.min(rawDelta, 0.08);
    const name = selectClip(data);
    const action = model.actions.get(name) ?? model.actions.get('Idle');
    if (!action) return;

    if (active.current?.name !== name) {
      const previous = active.current?.action;
      action.reset();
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
      action.setEffectiveTimeScale(THREE.MathUtils.clamp(0.85 + data.speedRatio * 0.95 + (data.surging ? 0.18 : 0), 0.8, 2.4));
    } else if (name === 'Jump') {
      // Jump and hurdle are two states within one continuous physics-controlled jump.
      // Seek the same clip as vertical velocity changes, rather than jumping twice.
      const initialVy = Math.max(1, getConfig('jumpVelocity'));
      const progress = THREE.MathUtils.clamp((initialVy - data.vy) / (2 * initialVy), 0, 0.999);
      action.paused = true;
      action.time = action.getClip().duration * progress;
    } else {
      const realDuration = name === 'Roll' ? 0.72 : name === 'Land' ? 0.14 : name === 'PushLeft' || name === 'PushRight' ? 0.26 :
        name === 'Stumble' ? (data.animState === 'pushed' ? 0.22 : 0.72) :
        name === 'Fall' ? 0.44 : name === 'Getup' ? 0.39 : null;
      action.setEffectiveTimeScale(realDuration ? action.getClip().duration / realDuration : 1);
    }

    if (!paused) model.mixer.update(dt);
    else model.mixer.update(0);

    if (lean.current && !paused) {
      const roll = name === 'Stumble' && data.animState === 'pushed' ? -data.pushDir * 0.22 : -data.lateralLean * 0.16;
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
