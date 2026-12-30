import React,{useEffect,useMemo,useRef} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import * as T from 'three';
import {hdrSky,SUN,rng} from './materials';
import type {RaceState} from '../../career/engine';
import {sampleTrack,createTrackSample,LANE_CENTERS} from '../../trackMath';

export function CinematicLighting({race,quality}:{race:RaceState;quality:React.MutableRefObject<number>}){
 const {gl,scene}=useThree(),sun=useRef<T.DirectionalLight>(null);
 const t=useMemo(()=>new T.Object3D(),[]),p=useMemo(createTrackSample,[]);
 useEffect(()=>{
  const sky=hdrSky(gl.extensions.has('EXT_color_buffer_float')),oldBg=scene.background,oldEnv=scene.environment;
  let env:any;
  scene.background=sky;scene.backgroundIntensity=.79;
  try{
   // A genuine HDR filtered light probe. No external HDRI fetch on first race.
   if(gl.extensions.has('EXT_color_buffer_float')){
    const generator=new T.PMREMGenerator(gl);env=generator.fromEquirectangular(sky);scene.environment=env.texture;scene.environmentIntensity=.68;generator.dispose();
   }
  }catch(e){console.warn('HDR reflection probe unavailable; direct lighting remains active.',e);}
  return()=>{scene.background=oldBg;scene.environment=oldEnv;env?.dispose();sky.dispose();};
 },[gl,scene]);
 useFrame(()=>{
  if(!sun.current)return;
  const r=race.runners[0];sampleTrack(r.s+5,r.lat,p);
  t.position.set(p.x,0,p.z);t.updateMatrixWorld();
  sun.current.position.copy(t.position).addScaledVector(SUN,30);
  sun.current.target=t;sun.current.castShadow=race.humanCount===1&&quality.current>0;
 });
 return <><primitive object={t}/><hemisphereLight args={['#dce7ff','#8b7566',1.28]}/><ambientLight color="#d8e2f3" intensity={.28}/>
 <directionalLight ref={sun} color="#ffdfb3" intensity={2.65} castShadow={race.humanCount===1} shadow-mapSize-width={1024} shadow-mapSize-height={1024} shadow-camera-near={1} shadow-camera-far={65} shadow-camera-left={-15} shadow-camera-right={15} shadow-camera-top={15} shadow-camera-bottom={-15} shadow-normalBias={.045} shadow-bias={-.00018} shadow-radius={3}/>
 <directionalLight position={[28,15,24]} color="#bcdaf8" intensity={.34}/><fog attach="fog" args={['#c9c9c5',74,230]}/></>;
}

// A fixed GPU particle pool for all runners, hazards and collectible effects.
type Particle={x:number;y:number;z:number;vx:number;vy:number;vz:number;life:number;max:number;size:number;r:number;g:number;b:number};
export function RaceParticles({race,paused}:{race:RaceState;paused:boolean}){
 const cap=240;
 const model=useMemo(()=>{
  const positions=new Float32Array(cap*3),color=new Float32Array(cap*3),sizes=new Float32Array(cap),alphas=new Float32Array(cap);
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));geo.setAttribute('tint',new T.BufferAttribute(color,3).setUsage(T.DynamicDrawUsage));geo.setAttribute('pointSize',new T.BufferAttribute(sizes,1).setUsage(T.DynamicDrawUsage));geo.setAttribute('opacity',new T.BufferAttribute(alphas,1).setUsage(T.DynamicDrawUsage));
  const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{pixelRatio:{value:1}},vertexShader:`attribute vec3 tint;attribute float pointSize;attribute float opacity;uniform float pixelRatio;varying vec3 c;varying float a;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp(pointSize*pixelRatio*320./max(1.,-mv.z),1.,36.);c=tint;a=opacity;}`,fragmentShader:`varying vec3 c;varying float a;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(c,a*pow(max(0.,1.-d),1.7));#include <colorspace_fragment>}`.replace(';#include',';\n#include')});
  const particles:Particle[]=Array.from({length:cap},()=>({x:0,y:0,z:0,vx:0,vy:0,vz:0,life:0,max:1,size:0,r:0,g:0,b:0}));
  return {geo,mat,positions,color,sizes,alphas,particles,random:rng(42),cursor:0,accum:0,taken:new Set<number>()};
 },[]);
 const p=useMemo(createTrackSample,[]);
 const emit=(x:number,y:number,z:number,vx:number,vy:number,vz:number,lifetime:number,size:number,color:number[])=>{
  const v=model.particles[model.cursor++%cap];Object.assign(v,{x,y,z,vx,vy,vz,life:lifetime,max:lifetime,size,r:color[0],g:color[1],b:color[2]});
 };
 useEffect(()=>()=>{model.geo.dispose();model.mat.dispose();},[model]);
 useFrame(({gl},delta)=>{
  if(paused)return;const dt=Math.min(.08,delta);model.accum+=dt;const rnd=model.random;const near=(s:number,behind:number,ahead:number)=>race.runners.some(r=>r.id<race.humanCount&&s-r.s>=-behind&&s-r.s<=ahead);
  if(model.accum>.075){model.accum=0;
   for(const r of race.runners){if(!near(r.s,25,25)||r.speed<2||r.y>.22)continue;sampleTrack(r.s-.44,r.lat,p);
    const boosted=r.boost>0;const n=boosted?5:2;
    for(let j=0;j<n;j++)emit(p.x+p.rx*(rnd()-.5)*.5,.07+r.y,p.z+p.rz*(rnd()-.5)*.5,-p.tx*(1.5+rnd()*2),.20+rnd()*.5,-p.tz*(1.5+rnd()*2),.25+rnd()*.32,boosted?.13:.12,boosted?[.38,.90,1.]:[.72,.42,.24]);
   }
   for(const o of race.obstacles){if(o.kind!=='fire'||!near(o.s,5,23))continue;sampleTrack(o.s,LANE_CENTERS[o.lane],p);emit(p.x+p.rx*(rnd()-.5)*1.6,.6+rnd()*.25,p.z+p.rz*(rnd()-.5)*1.6,(rnd()-.5)*.35,1.5+rnd(),(rnd()-.5)*.35,.35+rnd()*.5,.12,[1.,.34,.045]);}
  }
  for(const item of race.pickups){if(!item.taken||model.taken.has(item.id))continue;model.taken.add(item.id);if(!near(item.s,18,18))continue;sampleTrack(item.s,LANE_CENTERS[item.lane],p);
   for(let j=0;j<10;j++)emit(p.x,.8,p.z,(rnd()-.5)*3,1+rnd()*2,(rnd()-.5)*3,.28+rnd()*.3,.17,item.kind==='coin'?[1.,.79,.18]:[.22,.86,1.]);
  }
  for(let i=0;i<cap;i++){const a=model.particles[i],j=i*3;a.life=Math.max(0,a.life-dt);model.alphas[i]=a.life/a.max*.75;if(a.life<=0)continue;a.x+=a.vx*dt;a.y+=a.vy*dt;a.z+=a.vz*dt;a.vy-=.8*dt;model.positions[j]=a.x;model.positions[j+1]=a.y;model.positions[j+2]=a.z;model.color[j]=a.r;model.color[j+1]=a.g;model.color[j+2]=a.b;model.sizes[i]=a.size*(1+(1-a.life/a.max)*.55);}
  model.mat.uniforms.pixelRatio.value=gl.getPixelRatio();for(const a of Object.values(model.geo.attributes) as any[])a.needsUpdate=true;
 });
 return <points name="hr-race-particles" geometry={model.geo} material={model.mat} frustumCulled={false} dispose={null}/>;
}
