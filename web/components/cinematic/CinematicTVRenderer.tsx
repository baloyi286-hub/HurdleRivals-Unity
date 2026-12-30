import React,{useEffect,useMemo,useRef} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import * as T from 'three';
import {splitLayout} from '../../splitLayout';
import type {RaceState} from '../../career/engine';
import {SUN} from './materials';

/**
 * The Android TV renderer owns the sole render callback for solo AND split
 * screen. Each camera renders the same scene and simulation. A single HDR
 * buffer is reused for each pane, so post processing cannot bleed into another
 * player's view and an eight-player race does not allocate eight framebuffers.
 */
export function CinematicTVRenderer({race,cameras,quality,onFirstFrame}:{race:RaceState;cameras:T.PerspectiveCamera[];quality:React.MutableRefObject<number>;onFirstFrame:()=>void}){
 const {gl,scene,camera,size}=useThree(),rects=useMemo(()=>splitLayout(race.humanCount),[race.humanCount]);
 const project=useMemo(()=>new T.Vector3(),[]),frustum=useMemo(()=>new T.Frustum(),[]),viewProjection=useMemo(()=>new T.Matrix4(),[]),bound=useMemo(()=>new T.Sphere(new T.Vector3(),2.7),[]),runners=useRef<any[]>([]),velocities=useRef<number[]>([]),unsupported=useRef(false),firstFrame=useRef(false);
 const fx=useMemo(()=>{
  if(!gl.extensions.has('EXT_color_buffer_float'))return null;
  const target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:true,stencilBuffer:false,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
  const mat=new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{sceneTex:{value:target.texture},velocity:{value:0},sunUv:{value:new T.Vector2(-2,-2)},sunVisible:{value:0},sceneRect:{value:new T.Vector4(0,0,1,1)},edgeTexel:{value:new T.Vector2(.5,.5)}},
   vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}`,
   fragmentShader:`uniform sampler2D sceneTex;uniform float velocity;uniform vec2 sunUv;uniform float sunVisible;uniform vec4 sceneRect;uniform vec2 edgeTexel;varying vec2 vUv;
    vec3 sampleScene(vec2 uv){return texture2D(sceneTex,sceneRect.xy+clamp(uv,edgeTexel,vec2(1.)-edgeTexel)*sceneRect.zw).rgb;}
    vec3 film(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
    void main(){
     vec2 uv=vUv,delta=uv-vec2(.5,.57);float edge=smoothstep(.23,.72,length(delta*vec2(1.05,.9)));
     vec3 c=sampleScene(uv);float amount=edge*velocity*.035;
     if(amount>.001){c=c*.55+sampleScene(uv-delta*amount)*.25+sampleScene(uv-delta*amount*2.)*.20;}
     float d=length((uv-sunUv)*vec2(1.,1.2));float haze=exp(-d*5.)*.12*sunVisible;
     c+=vec3(1.,.69,.37)*haze;
     if(sunVisible>.5&&d<.8){vec2 ray=sunUv-uv;float scatter=0.;
       for(int i=1;i<=3;i++){vec3 q=sampleScene(uv+ray*float(i)*.15);scatter+=max(0.,dot(q,vec3(.2126,.7152,.0722))-1.8);}
       c+=vec3(1.,.79,.48)*min(.12,scatter*.022)*exp(-d*2.);
     }
     c=film(c*.86);c=clamp((c-.5)*1.06+.5,0.,1.);float l=dot(c,vec3(.2126,.7152,.0722));
     c=mix(vec3(l),c,1.10);c*=mix(vec3(.90,.96,1.045),vec3(1.065,1.012,.935),smoothstep(.22,.82,l));c*=1.-edge*.15;
     gl_FragColor=vec4(c,1.);
     #include <colorspace_fragment>
    }`});
  const passScene=new T.Scene(),passCamera=new T.Camera(),quad=new T.Mesh(new T.PlaneGeometry(2,2),mat);quad.frustumCulled=false;passScene.add(quad);
  return {target,mat,passScene,passCamera,quad};
 },[gl]);
 useEffect(()=>()=>{if(fx){fx.target.dispose();fx.mat.dispose();fx.quad.geometry.dispose();}},[fx]);
 useFrame((_,dt)=>{
  const w=size.width,h=size.height;if(!w||!h||gl.getContext().isContextLost())return;
  const count=rects.length,ratio=gl.getPixelRatio(),venue=scene.getObjectByName('hr-cinematic-venue'),particles=scene.getObjectByName('hr-race-particles') as any;
  // All transforms and skin poses belong to the same simulation frame.
  // Build world matrices once, not once per camera, and cull whole skinned
  // characters conservatively (the geometry itself is unchanged).
  if(runners.current.length!==race.runners.length){runners.current=[];scene.traverse(o=>{if(o.name==='hr-race-athlete')runners.current.push(o)});}
  const previousAuto=scene.matrixWorldAutoUpdate;scene.updateMatrixWorld();scene.matrixWorldAutoUpdate=false;
  let post=!!fx&&quality.current>0&&!unsupported.current;
  // Persistent atlas: one exact texel per output pixel, including odd player
  // counts. All views stay in the same framebuffer until the composite.
  const pw=Math.max(1,Math.floor(w*ratio)),ph=Math.max(1,Math.floor(h*ratio));
  if(post&&fx&&(fx.target.width!==pw||fx.target.height!==ph)){
   fx.target.setSize(pw,ph);gl.setRenderTarget(fx.target);
   const ctx=gl.getContext();if(ctx.checkFramebufferStatus(ctx.FRAMEBUFFER)!==ctx.FRAMEBUFFER_COMPLETE){unsupported.current=true;post=false;}
   gl.setRenderTarget(null);
  }
  const tiles=rects.map(r=>{
   const x=Math.floor(r.x*w),y=Math.floor((1-r.y-r.height)*h),width=Math.floor((r.x+r.width)*w)-x,height=Math.floor((1-r.y)*h)-y;
   const px=Math.floor(r.x*pw),py=Math.floor((1-r.y-r.height)*ph),tw=Math.floor((r.x+r.width)*pw)-px,th=Math.floor((1-r.y)*ph)-py;
   return {x,y,width,height,px,py,tw,th};
  });
  const prepare=(cam:any,i:number,t:typeof tiles[number])=>{
   const aspect=t.width/t.height;if(Math.abs(cam.aspect-aspect)>.0001){cam.aspect=aspect;cam.updateProjectionMatrix();}
   cam.updateMatrixWorld();
   viewProjection.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);frustum.setFromProjectionMatrix(viewProjection);
   for(const runner of runners.current){bound.center.setFromMatrixPosition(runner.matrixWorld);bound.center.y+=1.2;runner.visible=frustum.intersectsSphere(bound);}
   if(venue)for(const o of venue.children)if(o.name==='spectators'&&o instanceof T.InstancedMesh)o.visible=quality.current>0||cam.position.distanceTo(o.boundingSphere.center)<74;
   if(particles?.material?.uniforms?.pixelRatio)particles.material.uniforms.pixelRatio.value=Math.min(1.4,t.th/540);
  };
  try{
   for(let i=0;i<count;i++){
    const t=tiles[i],cam=i===0?camera as T.PerspectiveCamera:cameras[i-1];if(t.width<1||t.height<1||t.tw<1||t.th<1)continue;
    prepare(cam,i,t);
    if(post&&fx){
     fx.target.viewport.set(t.px,t.py,t.tw,t.th);fx.target.scissor.set(t.px,t.py,t.tw,t.th);fx.target.scissorTest=true;
     gl.setRenderTarget(fx.target);gl.render(scene,cam);
    }else{
     gl.setRenderTarget(null);gl.setViewport(t.x,t.y,t.width,t.height);gl.setScissor(t.x,t.y,t.width,t.height);gl.setScissorTest(true);gl.render(scene,cam);
    }
   }
   if(post&&fx){
    // Switch to the screen once, then grade each camera without resampling
    // pixels outside its own tile. No per-camera full-size oversampling.
    gl.setRenderTarget(null);
    for(let i=0;i<count;i++){
     const t=tiles[i],cam=i===0?camera as T.PerspectiveCamera:cameras[i-1];if(t.width<1||t.height<1||t.tw<1||t.th<1)continue;
     const runner=race.runners[i],speed=runner.boost>0?1:T.MathUtils.clamp((runner.speed-7)/17,0,.52);
     velocities.current[i]=T.MathUtils.lerp(velocities.current[i]??0,speed,Math.min(1,dt*8));fx.mat.uniforms.velocity.value=velocities.current[i];
     project.copy(cam.position).addScaledVector(SUN,150).project(cam);fx.mat.uniforms.sunUv.value.set(project.x*.5+.5,project.y*.5+.5);fx.mat.uniforms.sunVisible.value=project.z>0&&project.z<1?1:0;
     fx.mat.uniforms.sceneRect.value.set(t.px/pw,t.py/ph,t.tw/pw,t.th/ph);fx.mat.uniforms.edgeTexel.value.set(.5/t.tw,.5/t.th);
     gl.setViewport(t.x,t.y,t.width,t.height);gl.setScissor(t.x,t.y,t.width,t.height);gl.setScissorTest(true);gl.render(fx.passScene,fx.passCamera);
    }
   }
   if(!firstFrame.current){firstFrame.current=true;onFirstFrame();}
  }finally{
   for(const runner of runners.current)runner.visible=true;scene.matrixWorldAutoUpdate=previousAuto;gl.setRenderTarget(null);gl.setScissorTest(false);gl.setViewport(0,0,w,h);
  }
 },1);
 return null;
}
